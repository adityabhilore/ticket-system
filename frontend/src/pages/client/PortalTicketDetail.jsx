import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import api from '../../services/api';
import { FRIENDLY_STATUS } from '../../constants/statusConfig';
import { getSla } from '../../utils/sla';
import { PriorityLabel, SlaMeter, StatusTracker } from '../../components/ui/TicketLabels';
import CSATRating from '../../components/CSATRating';
import TicketAttachments from '../../components/TicketAttachments';

export default function PortalTicketDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const listSearch = useLocation().state?.listSearch || '';
  const { user } = useAuth();

  const [ticket, setTicket]       = useState(null);
  const [comments, setComments]   = useState([]);
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState('');
  const [comment, setComment]     = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [commentError, setCommentError] = useState('');
  const [commentSuccess, setCommentSuccess] = useState(false);
  const [, refreshCountdown]      = useState(0);

  const currentUserId = Number(user?.userId || user?.UserID || user?.id);

  const fetchTicket = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get(`/tickets/${id}`);
      const data = res.data.data || res.data;
      setTicket(data.ticket || data);
      const allComments = data.comments || [];
      setComments(allComments.filter(c => !c.IsInternal && c.isInternal !== true));
    } catch(err) {
      setError('Ticket not found or access denied');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { fetchTicket(); }, [fetchTicket]);

  // Refresh the countdown every minute
  useEffect(() => {
    const interval = setInterval(() => refreshCountdown((count) => count + 1), 60000);
    return () => clearInterval(interval);
  }, []);

  const handleComment = async (e) => {
    e.preventDefault();
    if (!comment.trim()) { 
      setCommentError('Please enter a comment'); 
      return; 
    }
    if (comment.trim().length < 5) { 
      setCommentError('Comment too short'); 
      return; 
    }
    setSubmitting(true);
    setCommentError('');
    try {
      await api.post(`/tickets/${id}/comment`, {
        content: comment.trim(),
        isInternal: false
      });
      setComment('');
      setCommentSuccess(true);
      setTimeout(() => setCommentSuccess(false), 3000);
      fetchTicket(); // Refresh comments
    } catch(err) {
      setCommentError(err?.response?.data?.message || 'Failed to post comment');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return (
    <div style={{display:'flex',alignItems:'center',justifyContent:'center',
      minHeight:'300px',color:'#9CA3AF',fontSize:'14px'}}>
      Loading ticket...
    </div>
  );

  if (error) return (
    <div className="portal-page">
      <div style={{background:'#FEF2F2',border:'1px solid #FECACA',borderRadius:'10px',
        padding:'24px',textAlign:'center'}}>
        <div style={{fontSize:'32px',marginBottom:'12px'}}>❌</div>
        <div style={{fontSize:'16px',fontWeight:'700',color:'#991B1B'}}>{error}</div>
        <button className="portal-btn-secondary" style={{marginTop:'16px'}}
          onClick={() => navigate(`/client/tickets${listSearch}`)}>
          Back to My Tickets
        </button>
      </div>
    </div>
  );

  const ticketNumber = ticket?.TicketID || ticket?.TicketId;

  return (
    <div className="portal-page">

      <button type="button" className="page-back" onClick={() => navigate(`/client/tickets${listSearch}`)}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <polyline points="15 18 9 12 15 6"/>
        </svg>
        Back to My Tickets
      </button>

      <div className="portal-page-header">
        <div>
          <h1 className="portal-page-title">{ticket?.Title}</h1>
          <p className="portal-page-sub">
            Ticket #{ticketNumber}, raised on{' '}
            {new Date(ticket?.CreatedAt).toLocaleDateString('en-IN', {
              day: 'numeric', month: 'long', year: 'numeric' })}
            {ticket?.AssignedToName && `, assigned to ${ticket.AssignedToName}`}
          </p>
        </div>
        <PriorityLabel priority={ticket?.PriorityName} />
      </div>

      <div className="portal-card" style={{ padding: '20px 22px', marginBottom: '20px' }}>
        <StatusTracker status={ticket?.StatusName} />
        <p style={{ margin: '14px 0 0', fontSize: '14px' }}>{FRIENDLY_STATUS[ticket?.StatusName]}</p>
        {getSla(ticket) && (
          <div style={{ marginTop: '18px' }}><SlaMeter ticket={ticket} wide /></div>
        )}
      </div>

      {/* Two column layout */}
      <div className="split-layout">

        {/* LEFT – Description + Comments */}
        <div style={{display:'flex',flexDirection:'column',gap:'16px'}}>

          {/* Description */}
          <div style={{background:'#fff',border:'1px solid #E2E8F0',
            borderRadius:'12px',padding:'20px 24px'}}>
            <div style={{fontSize:'13px',fontWeight:'700',color:'#1E293B',
              marginBottom:'12px'}}>Description</div>
            <div style={{fontSize:'14px',color:'#374151',lineHeight:'1.7',
              whiteSpace:'pre-wrap'}}>
              {ticket?.Description || 'No description provided.'}
            </div>
          </div>

          <TicketAttachments
            ticketId={id}
            canAdd={ticket?.StatusName !== 'Closed'}
          />

          {/* Comments */}
          <div style={{background:'#fff',border:'1px solid #E2E8F0',
            borderRadius:'12px',padding:'20px 24px'}}>
            <div style={{fontSize:'13px',fontWeight:'700',color:'#1E293B',
              marginBottom:'16px'}}>
              Comments ({comments.length})
            </div>

            {comments.length === 0 ? (
              <div style={{textAlign:'center',padding:'24px',color:'#9CA3AF',
                fontSize:'13px'}}>
                No comments yet. Add one below.
              </div>
            ) : (
              <div style={{display:'flex',flexDirection:'column',gap:'12px',
                marginBottom:'20px'}}>
                {comments.map((c, i) => {
                  const commentUserId = Number(c.UserID || c.UserId || c.userId || c.userid);
                  const isMe = Number.isFinite(currentUserId) && Number.isFinite(commentUserId)
                    ? commentUserId === currentUserId
                    : false;
                  return (
                    <div key={i} style={{
                      display:'flex',gap:'10px',
                      flexDirection: isMe ? 'row-reverse' : 'row',
                    }}>
                      <div style={{
                        width:'32px',height:'32px',borderRadius:'50%',
                        background: isMe ? '#4F46E5' : '#E2E8F0',
                        display:'flex',alignItems:'center',justifyContent:'center',
                        fontSize:'13px',fontWeight:'700',
                        color: isMe ? '#fff' : '#374151',
                        flexShrink:0,
                      }}>
                        {(c.UserName || c.userName || 'U').charAt(0).toUpperCase()}
                      </div>
                      <div style={{maxWidth:'75%'}}>
                        <div style={{
                          padding:'10px 14px',
                          background: isMe ? '#EEF2FF' : '#F8FAFC',
                          border: `1px solid ${isMe ? '#C7D2FE' : '#E2E8F0'}`,
                          borderRadius: isMe ? '12px 12px 2px 12px' : '12px 12px 12px 2px',
                          fontSize:'13px',color:'#374151',lineHeight:'1.6',
                        }}>
                          {c.Content || c.content}
                        </div>
                        <div style={{
                          fontSize:'11px',color:'#9CA3AF',marginTop:'4px',
                          textAlign: isMe ? 'right' : 'left',
                        }}>
                          {c.UserName || c.userName || 'User'} · {new Date(c.CreatedAt || c.createdAt).toLocaleDateString('en-IN',{
                            day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Add comment – only if not closed */}
            {ticket?.StatusName !== 'Closed' ? (
              <form onSubmit={handleComment}>
                <div style={{borderTop:'1px solid #F1F5F9',paddingTop:'16px'}}>
                  <div style={{background:'#FEF3C7',border:'1px solid #FCD34D',
                    borderRadius:'8px',padding:'10px 12px',marginBottom:'12px',
                    fontSize:'12px',color:'#92400E',fontWeight:'600'}}>
                    Status: {ticket?.StatusName} - You can add comments
                  </div>
                  <div style={{fontSize:'12px',fontWeight:'600',color:'#374151',
                    marginBottom:'8px'}}>Add a comment</div>
                  {commentError && (
                    <div style={{background:'#FEF2F2',border:'1px solid #FECACA',
                      color:'#991B1B',borderRadius:'8px',padding:'8px 12px',
                      fontSize:'12px',marginBottom:'8px'}}>
                      {commentError}
                    </div>
                  )}
                  {commentSuccess && (
                    <div style={{background:'#F0FDF4',border:'1px solid #BBF7D0',
                      color:'#065F46',borderRadius:'8px',padding:'8px 12px',
                      fontSize:'12px',marginBottom:'8px'}}>
                      Comment posted!
                    </div>
                  )}
                  <textarea
                    value={comment}
                    onChange={e => setComment(e.target.value)}
                    placeholder="Type your message or question here..."
                    disabled={submitting}
                    style={{width:'100%',padding:'10px 13px',border:'1.5px solid #E2E8F0',
                      borderRadius:'8px',fontSize:'13px',fontFamily:'inherit',
                      resize:'vertical',minHeight:'90px',outline:'none',
                      boxSizing:'border-box',color:'#1E293B',
                      transition:'border-color 0.15s'}}
                    onFocus={e => e.target.style.borderColor='#4F46E5'}
                    onBlur={e => e.target.style.borderColor='#E2E8F0'}
                  />
                  <div style={{display:'flex',justifyContent:'flex-end',marginTop:'8px'}}>
                    <button type="submit" disabled={submitting}
                      style={{padding:'9px 18px',background:'#4F46E5',color:'#fff',
                        border:'none',borderRadius:'8px',fontSize:'13px',
                        fontWeight:'600',cursor:'pointer',fontFamily:'inherit',
                        opacity: submitting ? 0.65 : 1}}>
                      {submitting ? 'Posting...' : 'Post Comment'}
                    </button>
                  </div>
                </div>
              </form>
            ) : (
              <div>
                <div style={{borderTop:'1px solid #F1F5F9',paddingTop:'14px'}}>
                  <div style={{textAlign:'center',fontSize:'13px',color:'#9CA3AF'}}>
                    This ticket is closed, so no more comments can be added.
                  </div>
                </div>
                
                {/* CSAT Rating Component - Show only when closed */}
                <CSATRating 
                  ticketId={id} 
                  ticketStatus={ticket?.StatusName}
                  onSuccess={() => {
                    setCommentSuccess(true);
                    setTimeout(() => setCommentSuccess(false), 5000);
                  }}
                />
              </div>
            )}
          </div>

        </div>

        {/* RIGHT – Ticket info sidebar */}
        <div style={{background:'#fff',border:'1px solid #E2E8F0',
          
          borderRadius:'12px',padding:'20px',
          boxShadow:'0 4px 12px rgba(79, 70, 229, 0.12)'}}>
          <div style={{fontSize:'13px',fontWeight:'700',color:'#1E293B',
            marginBottom:'16px'}}>Ticket Info</div>

          {[
            { label: 'Ticket ID', value: `#${ticketNumber}` },
            { label: 'Status', value: ticket?.StatusName },
            { label: 'Priority', value: ticket?.PriorityName },
            { label: 'Company', value: ticket?.CompanyName },
            ...(ticket?.ProductName ? [{ label: 'Product', value: `${ticket.ProductName} v${ticket.ProductVersion}` }] : []),
            { label: 'Assigned To', value: ticket?.AssignedToName || 'Not assigned yet' },
            { label: 'Created', value: new Date(ticket?.CreatedAt).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}) },
            { label: 'SLA Deadline', value: ticket?.SLADeadline?new Date(ticket.SLADeadline).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}):'Not set' },
          ].map(item => (
            <div key={item.label} style={{display:'flex',flexDirection:'column',
              gap:'2px',padding:'10px 0',borderBottom:'1px solid #F8FAFC'}}>
              <span style={{fontSize:'11px',fontWeight:'600',color:'#9CA3AF',
}}>
                {item.label}
              </span>
              <span style={{fontSize:'13px',fontWeight:'600',color:'#1E293B'}}>
                {item.value}
              </span>
            </div>
          ))}

          {/* Need help button */}
          <button
            onClick={() => navigate('/client/tickets/new')}
            style={{width:'100%',marginTop:'16px',padding:'10px',
              background:'#EEF2FF',color:'#4F46E5',border:'1px solid #C7D2FE',
              borderRadius:'8px',fontSize:'13px',fontWeight:'600',
              cursor:'pointer',fontFamily:'inherit'}}>
            Raise another ticket
          </button>
        </div>

      </div>
    </div>
  );
}

