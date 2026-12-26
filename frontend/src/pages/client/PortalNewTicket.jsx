import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import api from '../../services/api';
import useResponseTimes from '../../hooks/useResponseTimes';
import { PRIORITY_COLORS } from '../../constants/statusConfig';
import FilePicker from '../../components/ui/FilePicker';
import ArticleSuggestions from '../../components/ArticleSuggestions';
import { notify } from '../../components/ui/Feedback';
import { uploadAttachments } from '../../services/attachmentService';

const PRIORITIES = [
  {
    id: '1', name: 'Critical', ...PRIORITY_COLORS.Critical, border: 'var(--line)',
    desc: 'Service unavailable or severe business impact',
    example: 'e.g. Login unavailable, key service interruption',
  },
  {
    id: '2', name: 'High', ...PRIORITY_COLORS.High, border: 'var(--line)',
    desc: 'Major feature issue with limited workaround',
    example: 'e.g. Reports failing, workflow blocked for users',
  },
  {
    id: '3', name: 'Medium', ...PRIORITY_COLORS.Medium, border: 'var(--line)',
    desc: 'Minor issue with manageable impact',
    example: 'e.g. UI inconsistency, slow response, small calculation issue',
  },
  {
    id: '4', name: 'Low', ...PRIORITY_COLORS.Low, border: 'var(--line)',
    desc: 'General help request or enhancement suggestion',
    example: 'e.g. Export guidance, improvement request',
  },
];

const CATEGORIES = [
  { id: 'login', name: 'Login / Access Issue', icon: '📱', color: '#4F46E5', tips: ['What error message appears?', 'Single user or multiple users?', 'When did it start?'] },
  { id: 'payment', name: 'Payment / Billing Issue', icon: '💳', color: '#7C3AED', tips: ['Transaction ID?', 'Payment method used?', 'Expected vs actual amount?'] },
  { id: 'reports', name: 'Reports / Analytics Issue', icon: '📊', color: '#0EA5E9', tips: ['Which report failed?', 'Date range selected?', 'Download or view issue?'] },
  { id: 'performance', name: 'Slow Performance', icon: '⚡', color: '#F59E0B', tips: ['Which page is slow?', 'Approximate load time?', 'Happens always or sometimes?'] },
  { id: 'data', name: 'Data Mismatch / Missing Data', icon: '📋', color: '#059669', tips: ['What data is missing?', 'Any affected record IDs?', 'Expected result?'] },
  { id: 'permission', name: 'Permission / Role Issue', icon: '🔐', color: '#DC2626', tips: ['Which user/role?', 'What action is blocked?', 'Screenshot of error?'] },
  { id: 'integration', name: 'Integration / API Issue', icon: '🔌', color: '#2563EB', tips: ['Which integration?', 'Error response/code?', 'When did it last work?'] },
  { id: 'feature', name: 'Feature Request', icon: '💡', color: '#7C3AED', tips: ['What problem does it solve?', 'Who needs this?', 'What should the workflow be?'] },
  { id: 'help', name: 'General Help', icon: '📖', color: '#0EA5E9', tips: ['What are you trying to do?', 'Where are you stuck?', 'What have you tried?'] },
  { id: 'other', name: 'Other (Custom Issue Type)', icon: '➕', color: '#6B7280', tips: ['Describe the issue type in your own words', 'Include impacted area and urgency', 'Add any useful references'] },
];

const COMMON_ISSUES = [
  'Cannot login to system',
  'Payment processing error',
  'Reports not generating',
  'Dashboard loading slow',
  'Data export failure',
  'User permission issue',
];

function getAutoPriority(title, desc) {
  const text = (title + ' ' + desc).toLowerCase();
  if (/down|fail|crash|broken|cannot access|blocked|critical/.test(text)) return '1';
  if (/error|issue|problem|bug|not work/.test(text)) return '2';
  if (/slow|glitch|minor|UI/.test(text)) return '3';
  return '3';
}

export default function PortalNewTicket() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [form, setForm] = useState({ title:'', description:'', priorityId:'3', category: '', customIssueType: '', productId: '' });
  const [error, setError]     = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(null);
  const responseTimes = useResponseTimes();
  const [products, setProducts] = useState([]);
  const [files, setFiles] = useState([]);
  const [filesFailed, setFilesFailed] = useState(false);

  // Load from localStorage on mount and fetch products when user is available
  useEffect(() => {
    const saved = localStorage.getItem('newTicketDraft');
    if (saved) {
      try {
        setForm(JSON.parse(saved));
      } catch (e) { console.error(e); }
    }
  }, []);

  // Fetch products when user is available
  useEffect(() => {
    if (user?.companyId) {
      fetchCompanyProducts();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.companyId]);

  const fetchCompanyProducts = async () => {
    try {
      if (!user?.companyId) {
        console.warn('No companyId found');
        return;
      }
      const res = await api.get(`/products/company/${user.companyId}`);
      setProducts(Array.isArray(res.data?.data) ? res.data.data : []);
    } catch (err) {
      console.error('Failed to fetch products:', err);
    }
  };

  // Auto-save draft
  useEffect(() => {
    const timer = setTimeout(() => {
      localStorage.setItem('newTicketDraft', JSON.stringify(form));
    }, 1000);
    return () => clearTimeout(timer);
  }, [form]);

  const suggestedId = form.title || form.description
    ? getAutoPriority(form.title, form.description)
    : null;
  const selected = PRIORITIES.find(p => p.id === form.priorityId);
  const selectedCat = CATEGORIES.find(c => c.id === form.category);
  const selectedIssueTypeLabel = form.category === 'other'
    ? form.customIssueType?.trim()
    : selectedCat?.name;
  const tipsThemeColor = selectedCat?.color || '#6B7280';
  const tipsTitle = selectedCat?.name || 'Custom Issue Type';
  const tipsList = selectedCat?.tips || ['Describe impact clearly', 'Mention where issue occurs', 'Add expected vs actual behavior'];
  const readyToSubmit = form.title?.length >= 5 && form.description?.length >= 10;

  const handleSolved = () => {
    localStorage.removeItem('newTicketDraft');
    notify.success('Glad that helped. No ticket was created.');
    navigate('/client');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.title.trim()) { setError('Please enter an issue title'); return; }
    if (form.title.trim().length < 5) {
      setError('Title must be at least 5 characters'); return;
    }
    if (!form.description.trim()) {
      setError('Please describe your issue'); return;
    }
    if (form.description.trim().length < 10) {
      setError('Description must be at least 10 characters'); return;
    }
    if (form.category === 'other' && !form.customIssueType?.trim()) {
      setError('Please specify your custom issue type'); return;
    }
    setLoading(true);
    try {
      const issueTypeLine = selectedIssueTypeLabel ? `[Issue Type: ${selectedIssueTypeLabel}]\n\n` : '';
      const res = await api.post('/tickets', {
        title: form.title.trim(),
        description: `${issueTypeLine}${form.description.trim()}`,
        priorityId: parseInt(form.priorityId),
        productId: form.productId ? parseInt(form.productId) : null,
      });
      const id = res.data.ticketId || res.data.data?.ticketId || res.data.data?.TicketId;
      // The ticket exists now, so a failed upload must not look like a failed ticket.
      if (files.length > 0) {
        try {
          await uploadAttachments(id, files);
        } catch (uploadErr) {
          setFilesFailed(true);
        }
      }
      setSuccess(id);
      localStorage.removeItem('newTicketDraft');
    } catch(err) {
      setError(err?.response?.data?.message || 'Failed to submit. Please try again.');
    } finally { setLoading(false); }
  };

  const css = `
    @keyframes fadeIn{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
    @keyframes scaleIn{from{opacity:0;transform:scale(0.95)}to{opacity:1;transform:scale(1)}}
    @keyframes pulse{0%,100%{opacity:1}50%{opacity:0.5}}
    textarea:focus,input:focus{outline:none!important;}
    textarea::placeholder,input::placeholder{color:#9CA3AF;}
    .confetti{position:fixed;pointer-events:none;width:10px;height:10px;border-radius:50%}
  `;

  if (success !== null) return (
    <div style={{display:'flex',alignItems:'center',justifyContent:'center',
      minHeight:'100vh',padding:'24px',background:'#F8FAFC',
      fontFamily: 'inherit'}}>
      <style>{css}</style>
      <div style={{background:'#fff',border:'1px solid #BBF7D0',borderRadius:'16px',
        padding:'48px 40px',maxWidth:'440px',width:'100%',textAlign:'center',
        boxShadow:'0 8px 24px rgba(0,0,0,0.08)',animation:'scaleIn 0.3s ease'}}>
        <div style={{width:'80px',height:'80px',background:selectedCat?selectedCat.color+'20':'#D1FAE5',
          borderRadius:'50%',display:'flex',alignItems:'center',
          justifyContent:'center',fontSize:'40px',margin:'0 auto 24px',animation:'pulse 2s ease-in-out infinite'}}>
          ✅
        </div>
        <div style={{fontSize:'24px',fontWeight:'700',color:'#065F46',
          marginBottom:'8px'}}>Request Submitted</div>
        {success && (
          <div style={{display:'inline-block',background:'#EEF2FF',color:'#4F46E5',
            padding:'4px 14px',borderRadius:'999px',fontSize:'13px',
            fontWeight:'700',marginBottom:'16px'}}>
            Ticket #{success}
          </div>
        )}
        <div style={{fontSize:'14px',color:'#6B7280',marginBottom:'12px',lineHeight:'1.6'}}>
          Your {(selectedIssueTypeLabel || 'support request').toLowerCase()} has been submitted successfully.
        </div>
        <div style={{fontSize:'13px',color:'#9CA3AF',marginBottom:'28px'}}>
          {responseTimes[selected?.name]
            ? `We aim to resolve it within ${responseTimes[selected.name]}.`
            : 'We will email you when there is an update.'}
        </div>
        {filesFailed && (
          <div role="alert" style={{background:'#FEF3C7',border:'1px solid #FCD34D',color:'#92400E',
            borderRadius:'8px',padding:'10px 12px',fontSize:'13px',marginBottom:'20px'}}>
            Your files could not be uploaded. Open the ticket to add them again.
          </div>
        )}
        <div style={{display:'flex',gap:'10px',justifyContent:'center'}}>
          <button onClick={()=>navigate('/client/tickets')}
            style={{padding:'10px 20px',background:'#4F46E5',color:'#fff',
              border:'none',borderRadius:'8px',fontSize:'13px',fontWeight:'700',
              cursor:'pointer',fontFamily:'inherit',
              boxShadow:'0 4px 12px rgba(79,70,229,0.3)'}}>
            View My Tickets
          </button>
          <button onClick={()=>{setSuccess(null);setFiles([]);setFilesFailed(false);setForm({title:'',description:'',priorityId:'3',category:'',customIssueType:''})}}
            style={{padding:'10px 20px',background:'#F3F4F6',color:'#374151',
              border:'1px solid #E5E7EB',borderRadius:'8px',fontSize:'13px',
              fontWeight:'600',cursor:'pointer',fontFamily:'inherit'}}>
            Submit Another
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div style={{fontFamily: 'inherit'}}>
      <style>{css}</style>

      <div className="page-header">
        <div>
          <button type="button" className="page-back" onClick={() => navigate('/client/tickets')}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <polyline points="15 18 9 12 15 6"/>
            </svg>
            Back to My Tickets
          </button>
          <h1 className="page-title">Raise a ticket</h1>
          <p className="page-welcome">Tell us what went wrong and how urgent it is</p>
        </div>
      </div>

      {/* CONTENT */}
      <div className="page-content-wrapper split-layout">

        {/* LEFT – Form */}
        <div style={{background:'#fff',border:'1px solid #E2E8F0',
          borderRadius:'12px',padding:'24px',
          boxShadow:'0 1px 3px rgba(0,0,0,0.06)',animation:'fadeIn 0.3s ease'}}>

          {error&&(
            <div style={{background:'#FEF2F2',border:'1px solid #FECACA',
              color:'#991B1B',borderRadius:'8px',padding:'10px 14px',
              fontSize:'13px',marginBottom:'20px',display:'flex',
              alignItems:'center',gap:'8px'}}>
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit}>

            {/* Category selector */}
            <div style={{marginBottom:'20px'}}>
              <label style={{display:'block',fontSize:'13px',fontWeight:'700',
                color:'#374151',marginBottom:'10px'}}>
                Issue Type
              </label>
              <div style={{position:'relative',marginBottom:'10px'}}>
                <select
                  value={form.category}
                  onChange={e=>setForm({...form,category:e.target.value,customIssueType:e.target.value==='other'?form.customIssueType:''})}
                  style={{width:'100%',padding:'12px 38px 12px 14px',border:`1.5px solid ${form.category ? '#4F46E5' : '#E2E8F0'}`,
                    borderRadius:'8px',fontSize:'14px',fontFamily: 'inherit',
                    color:'#1E293B',boxSizing:'border-box',outline:'none',background:'#fff',
                    appearance:'none'}}>
                  <option value="">Select issue type (optional)</option>
                  {CATEGORIES.map(cat => (
                    <option key={cat.id} value={cat.id}>{cat.icon} {cat.name}</option>
                  ))}
                </select>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none"
                  stroke="#9CA3AF" strokeWidth="2" strokeLinecap="round"
                  style={{position:'absolute',right:'12px',top:'50%',transform:'translateY(-50%)',pointerEvents:'none'}}>
                  <polyline points="6 9 12 15 18 9"/>
                </svg>
              </div>

              {form.category === 'other' && (
                <input
                  type="text"
                  value={form.customIssueType}
                  onChange={e=>setForm({...form,customIssueType:e.target.value})}
                  placeholder="Enter your issue type (e.g. Mobile app crash, Invoice mismatch)"
                  maxLength={100}
                  style={{width:'100%',padding:'11px 12px',border:`1.5px solid ${form.customIssueType?.trim() ? '#10B981' : '#E2E8F0'}`,
                    borderRadius:'8px',fontSize:'13px',fontFamily: 'inherit',
                    color:'#1E293B',boxSizing:'border-box',outline:'none',background:'#fff'}}
                />
              )}

              <div style={{fontSize:'11px',color:'#9CA3AF'}}>
                Can't find a matching type? Choose <strong>Other</strong> and enter your own.
              </div>
            </div>

            {/* Product selector */}
            <div style={{marginBottom:'20px'}}>
              <label style={{display:'block',fontSize:'13px',fontWeight:'700',color:'#374151',marginBottom:'10px',}}>Product (Optional)</label>
              <div style={{position:'relative'}}>
                <select value={form.productId} onChange={e=>setForm({...form,productId:e.target.value})} style={{width:'100%',padding:'12px 38px 12px 14px',border:`1.5px solid ${form.productId ? '#4F46E5' : '#E2E8F0'}`,borderRadius:'8px',fontSize:'14px',fontFamily: 'inherit',color:'#1E293B',boxSizing:'border-box',outline:'none',background:'#fff',appearance:'none'}}>
                  <option value="">Select a product (optional)</option>
                  {products.length > 0 ? (
                    products.map(prod => (<option key={prod.ProductID} value={prod.ProductID}>{prod.ProductName} v{prod.ProductVersion}</option>))
                  ) : (
                    <option value="" disabled>No products assigned to your company</option>
                  )}
                </select>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#9CA3AF" strokeWidth="2" strokeLinecap="round" style={{position:'absolute',right:'12px',top:'50%',transform:'translateY(-50%)',pointerEvents:'none'}}><polyline points="6 9 12 15 18 9"/></svg>
              </div>
              {products.length === 0 && (
                <div style={{fontSize:'11px',color:'#9CA3AF',marginTop:'5px'}}>
                  💡 No products assigned yet. Contact your account manager if you need access to additional products.
                </div>
              )}
            </div>

            {/* Title */}
            <div style={{marginBottom:'20px'}}>
              <label style={{display:'block',fontSize:'13px',fontWeight:'700',
                color:'#374151',marginBottom:'8px'}}>
                Issue Title <span style={{color:'#4F46E5'}}>*</span>
              </label>
              <input type="text"
                placeholder="e.g. Cannot login to the system after password reset"
                value={form.title}
                onChange={e=>setForm({...form,title:e.target.value})}
                disabled={loading} maxLength={200}
                style={{width:'100%',padding:'12px 14px',
                  border:`1.5px solid ${form.title?.length >= 5?'#10B981':'#E2E8F0'}`,
                  borderRadius:'8px',fontSize:'14px',fontFamily: 'inherit',
                  color:'#1E293B',boxSizing:'border-box',
                  transition:'border-color 0.15s',background:'#fff'}}
                onFocus={e=>e.target.style.borderColor='#4F46E5'}
                onBlur={e=>e.target.style.borderColor=form.title?.length >= 5?'#10B981':'#E2E8F0'}/>
              <div style={{display:'flex',justifyContent:'space-between',
                marginTop:'5px',fontSize:'11px',color:'#9CA3AF'}}>
                <span>Be specific</span>
                <span style={{color:form.title.length>180?'#EF4444':'#9CA3AF'}}>
                  {form.title.length}/200
                </span>
              </div>
            </div>

            <ArticleSuggestions text={form.title || ''} onSolved={handleSolved} />

            {/* Quick issues */}
            <div style={{marginBottom:'20px',padding:'12px',background:'#F8FAFC',
              borderRadius:'8px',border:'1px solid #E2E8F0'}}>
              <div style={{fontSize:'11px',fontWeight:'700',color:'#6B7280',
                marginBottom:'8px',}}>Quick templates:</div>
              <div style={{fontSize:'11px',color:'#9CA3AF',marginBottom:'8px'}}>
                Optional – pick one to autofill title, or type your own title manually.
              </div>
              <div style={{display:'flex',flexWrap:'wrap',gap:'6px'}}>
                {COMMON_ISSUES.map((issue,i)=>(
                  <button key={i} type="button"
                    onClick={()=>setForm({...form,title:issue})}
                    style={{padding:'5px 10px',background:'#fff',border:'1px solid #D1D5DB',
                      borderRadius:'6px',fontSize:'11px',color:'#6B7280',cursor:'pointer',
                      fontFamily:'inherit',transition:'all 0.15s'}}
                    onMouseEnter={e=>{e.currentTarget.style.background='#EEF2FF';e.currentTarget.style.borderColor='#4F46E5'}}
                    onMouseLeave={e=>{e.currentTarget.style.background='#fff';e.currentTarget.style.borderColor='#D1D5DB'}}>
                    {issue}
                  </button>
                ))}
              </div>
            </div>

            {/* Description with checklist */}
            <div style={{marginBottom:'20px'}}>
              <label style={{display:'block',fontSize:'13px',fontWeight:'700',
                color:'#374151',marginBottom:'8px'}}>
                Description <span style={{color:'#4F46E5'}}>*</span>
              </label>
              <textarea
                placeholder={`What happened?\nWhen did it start?\nSteps to reproduce\nError messages (if any)\nWhat you expected to happen`}
                value={form.description}
                onChange={e=>setForm({...form,description:e.target.value})}
                disabled={loading} rows={7}
                style={{width:'100%',padding:'12px 14px',
                  border:`1.5px solid ${form.description?.length >= 10?'#10B981':'#E2E8F0'}`,
                  borderRadius:'8px',fontSize:'14px',fontFamily: 'inherit',
                  color:'#1E293B',resize:'vertical',minHeight:'140px',
                  boxSizing:'border-box',lineHeight:'1.6',
                  transition:'border-color 0.15s',background:'#fff'}}
                onFocus={e=>e.target.style.borderColor='#4F46E5'}
                onBlur={e=>e.target.style.borderColor=form.description?.length >= 10?'#10B981':'#E2E8F0'}/>
              <div style={{display:'flex',justifyContent:'space-between',
                marginTop:'5px',fontSize:'11px',color:'#9CA3AF'}}>
                <span>{form.description?.length >= 100 ? '✅ Great!' : form.description?.length >= 30 ? '👍 Good' : '👉 Keep typing'}</span>
                <span style={{color:form.description?.length >= 100?'#10B981':form.description?.length >= 30?'#EAB308':'#9CA3AF'}}>
                  {form.description?.length || 0} chars
                </span>
              </div>
            </div>

            {/* Files */}
            <div style={{marginBottom:'24px'}}>
              <div style={{fontSize:'13px',fontWeight:'700',color:'#374151',marginBottom:'8px'}}>
                Screenshots or files (optional)
              </div>
              <FilePicker files={files} onChange={setFiles} disabled={loading} />
            </div>

            {/* Priority selector with suggestion */}
            <div style={{marginBottom:'24px'}}>
              <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',
                marginBottom:'10px'}}>
                <label style={{fontSize:'13px',fontWeight:'700',
                  color:'#374151',}}>
                  Priority <span style={{color:'#4F46E5'}}>*</span>
                </label>
                {suggestedId && suggestedId !== form.priorityId && (
                  <button type="button"
                    onClick={()=>setForm({...form,priorityId:suggestedId})}
                    style={{fontSize:'11px',color:'#4F46E5',background:'#EEF2FF',
                      border:'1px solid #BFDBFE',padding:'3px 8px',borderRadius:'6px',
                      cursor:'pointer',fontFamily:'inherit',fontWeight:'600'}}>
                    Use Suggested
                  </button>
                )}
              </div>

              {/* Quick dropdown selector */}
              <div style={{marginBottom:'12px'}}>
                <select value={form.priorityId} onChange={e=>setForm({...form,priorityId:e.target.value})}
                  style={{width:'100%',padding:'11px 14px',border:'1.5px solid #E2E8F0',
                    borderRadius:'8px',fontSize:'14px',fontFamily: 'inherit',
                    color:'#1E293B',background:'#fff',cursor:'pointer',fontWeight:'600',
                    transition:'all 0.15s',outline:'none',boxSizing:'border-box',
                    appearance:'none',backgroundImage:`url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%234F46E5' d='M6 9L1 4h10z'/%3E%3C/svg%3E")`,
                    backgroundRepeat:'no-repeat',backgroundPosition:'right 12px center',
                    paddingRight:'36px'}}>
                  {PRIORITIES.map(p=>(
                    <option key={p.id} value={p.id}>
                      {p.name}{responseTimes[p.name] ? ` (${responseTimes[p.name]})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Visual cards grid */}
              <div style={{display:'grid',gridTemplateColumns:'repeat(2,1fr)',
                gap:'10px'}}>
                {PRIORITIES.map(p=>{
                  const isSelected = form.priorityId === p.id;
                  return (
                    <div key={p.id} onClick={()=>setForm({...form,priorityId:p.id})}
                      style={{padding:'14px',border:`2px solid ${isSelected?p.dot:p.border}`,
                        borderRadius:'10px',cursor:'pointer',
                        background:isSelected?p.bg:'#fff',
                        transition:'all 0.15s',boxShadow:isSelected?`0 0 0 3px ${p.dot}20`:'none'}}
                      onMouseEnter={e=>{if(!isSelected)e.currentTarget.style.borderColor=p.dot}}
                      onMouseLeave={e=>{if(!isSelected)e.currentTarget.style.borderColor=p.border}}>
                      <div style={{display:'flex',alignItems:'center',
                        justifyContent:'space-between',marginBottom:'5px'}}>
                        <span style={{fontSize:'14px',fontWeight:'700',
                          color:isSelected?p.color:'#1E293B'}}>
                          {p.name}
                        </span>
                        <span style={{fontSize:'11px',fontWeight:'700',
                          color:isSelected?p.color:'#9CA3AF',
                          background:isSelected?p.dot+'20':'#F1F5F9',
                          padding:'2px 7px',borderRadius:'999px'}}>
                          {responseTimes[p.name]}
                        </span>
                      </div>
                      <div style={{fontSize:'12px',color:isSelected?p.color:'#6B7280',
                        marginBottom:'4px',lineHeight:'1.4'}}>{p.desc}</div>
                      {isSelected&&(
                        <div style={{marginTop:'8px',display:'flex',
                          alignItems:'center',gap:'5px',fontSize:'11px',
                          color:p.color,fontWeight:'700'}}>
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none"
                            stroke="currentColor" strokeWidth="3" strokeLinecap="round">
                            <polyline points="20 6 9 17 4 12"/>
                          </svg>
                          Selected
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Submit */}
            <div style={{display:'flex',gap:'10px',justifyContent:'flex-end',
              paddingTop:'16px',borderTop:'1px solid #F1F5F9'}}>
              <button type="button" onClick={()=>navigate('/client/tickets')}
                disabled={loading}
                style={{padding:'11px 20px',background:'#F3F4F6',color:'#374151',
                  border:'1px solid #E5E7EB',borderRadius:'8px',fontSize:'13px',
                  fontWeight:'600',cursor:'pointer',fontFamily:'inherit'}}>
                Cancel
              </button>
              <button type="submit" disabled={loading || !readyToSubmit}
                style={{padding:'11px 24px',
                  background:loading?'#9CA3AF':readyToSubmit?'#4F46E5':'#D1D5DB',
                  color:'#fff',border:'none',borderRadius:'8px',
                  fontSize:'14px',fontWeight:'700',cursor:loading?'not-allowed':readyToSubmit?'pointer':'not-allowed',
                  fontFamily:'inherit',transition:'all 0.15s',
                  boxShadow:readyToSubmit?'0 4px 12px rgba(79,70,229,0.3)':'none'}}>
                {loading?'Submitting...':'Submit Ticket'}
              </button>
            </div>
          </form>
        </div>

        {/* RIGHT – Smart sidebar */}
        <div style={{display:'flex',flexDirection:'column',gap:'12px',
          animation:'fadeIn 0.3s ease 0.1s both'}}>

          {/* Category tips */}
          {(selectedCat || form.category === 'other')&&(
            <div style={{background:tipsThemeColor+'10',border:`1px solid ${tipsThemeColor}30`,
              borderRadius:'12px',padding:'16px'}}>
              <div style={{fontSize:'13px',fontWeight:'700',color:tipsThemeColor,
                marginBottom:'10px'}}>{tipsTitle} Tips</div>
              {tipsList.map((tip,i)=>(
                <div key={i} style={{display:'flex',alignItems:'flex-start',
                  gap:'6px',marginBottom:'6px',fontSize:'12px',color:'#374151'}}>
                  <span style={{flexShrink:0,marginTop:'1px',color:tipsThemeColor}}>✓</span>
                  <span>{tip}</span>
                </div>
              ))}
            </div>
          )}

          {/* What happens next */}
          <div style={{background:'#fff',border:'1px solid #E2E8F0',
            borderRadius:'12px',padding:'18px',
            boxShadow:'0 1px 3px rgba(0,0,0,0.06)'}}>
            <div style={{fontSize:'14px',fontWeight:'700',color:'#1E293B',
              marginBottom:'14px'}}>What happens next</div>
            {[
              {n:'1',text:'Your ticket is submitted with a unique ID'},
              {n:'2',text:'It goes straight to an available engineer'},
              {n:'3',text:'Engineer works on your issue'},
              {n:'4',text:'You get notified when resolved'},
            ].map(step=>(
              <div key={step.n} style={{display:'flex',alignItems:'flex-start',
                gap:'10px',marginBottom:'10px'}}>
                <div style={{width:'22px',height:'22px',borderRadius:'50%',
                  background:'var(--brand)',display:'flex',alignItems:'center',
                  justifyContent:'center',color:'#fff',fontSize:'11px',
                  fontWeight:'700',flexShrink:0,marginTop:'1px'}}>
                  {step.n}
                </div>
                <span style={{fontSize:'12px',color:'#374151',lineHeight:'1.5'}}>
                  {step.text}
                </span>
              </div>
            ))}
          </div>

          {/* SLA times */}
          <div style={{background:'#fff',border:'1px solid #E2E8F0',
            borderRadius:'12px',padding:'18px',
            boxShadow:'0 1px 3px rgba(0,0,0,0.06)'}}>
            <div style={{fontSize:'14px',fontWeight:'700',color:'#1E293B',
              marginBottom:'14px'}}>Time to resolve</div>
            {PRIORITIES.map(p=>(
              <div key={p.id} style={{display:'flex',alignItems:'center',
                gap:'10px',padding:'8px 0',
                borderBottom:p.id!=='4'?'1px solid #F8FAFC':'none'}}>
                <div style={{width:'10px',height:'10px',borderRadius:'50%',
                  background:p.dot,flexShrink:0}}/>
                <span style={{fontSize:'13px',color:'#374151',flex:1,fontWeight:'500'}}>
                  {p.name}
                </span>
                <span style={{fontSize:'13px',fontWeight:'700',color:p.color}}>
                  {responseTimes[p.name] || '–'}
                </span>
              </div>
            ))}
          </div>

        </div>
      </div>
    </div>
  );
}

