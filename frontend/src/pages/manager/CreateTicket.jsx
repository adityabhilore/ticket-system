import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import ticketService from '../../services/ticketService';
import api from '../../services/api';
import useResponseTimes from '../../hooks/useResponseTimes';
import { showError } from '../../utils/helpers';
import FilePicker from '../../components/ui/FilePicker';
import { notify } from '../../components/ui/Feedback';
import { uploadAttachments } from '../../services/attachmentService';
import '../../styles/main.css';

const CreateTicket = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const responseTimes = useResponseTimes();
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    priorityId: '3',
    productId: '',
  });
  const [files, setFiles] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Fetch products assigned to the user's company
  useEffect(() => {
    const fetchCompanyProducts = async () => {
      try {
        if (user?.companyId) {
          const res = await api.get(`/products/company/${user.companyId}`);
          setProducts(res.data?.data || []);
        }
      } catch (err) {
        console.error('Failed to fetch company products:', err);
      }
    };

    fetchCompanyProducts();
  }, [user?.companyId]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    // Validation
    if (!formData.title.trim()) {
      setError('Title is required');
      setLoading(false);
      return;
    }

    if (!formData.description.trim()) {
      setError('Description is required');
      setLoading(false);
      return;
    }

    try {
      const response = await ticketService.createTicket(
        formData.title,
        formData.description,
        parseInt(formData.priorityId, 10),
        formData.productId ? parseInt(formData.productId, 10) : null
      );

      if (response.success) {
        const createdTicketId = response.ticketId;
        // The ticket exists now, so a failed upload must not look like a failed ticket.
        if (files.length > 0) {
          try {
            await uploadAttachments(createdTicketId, files);
          } catch (uploadErr) {
            notify.error('The ticket was created, but the files could not be uploaded. Add them again here.');
          }
        }
        setSuccess('Ticket created successfully! Redirecting...');
        setTimeout(() => {
          navigate(`/tickets/${createdTicketId}`);
        }, 1500);
      }
    } catch (err) {
      setError(showError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <div className="card-header">
        <div>
          <h1 className="card-title">Create New Ticket</h1>
          <p className="card-subtitle">Add issue details, choose a priority, and attach screenshots or files.</p>
        </div>
      </div>

      {error && (
        <div className="alert alert-danger">
          {error}
        </div>
      )}

      {success && (
        <div className="alert alert-success">
          {success}
        </div>
      )}

      <div className="card">
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="title">Ticket Title *</label>
            <input
              type="text"
              id="title"
              name="title"
              value={formData.title}
              onChange={handleChange}
              placeholder="Enter short title for the issue"
              disabled={loading}
              maxLength="255"
            />
          </div>

          <div className="form-group">
            <label htmlFor="description">Description *</label>
            <textarea
              id="description"
              name="description"
              value={formData.description}
              onChange={handleChange}
              placeholder="Provide detailed description of the issue"
              disabled={loading}
            />
          </div>

          <div className="form-group">
            <label htmlFor="priorityId">Priority Level</label>
            <select
              id="priorityId"
              name="priorityId"
              value={formData.priorityId}
              onChange={handleChange}
              disabled={loading}
            >
              <option value="4">Low{responseTimes.Low && ` (${responseTimes.Low})`}</option>
              <option value="3">Medium{responseTimes.Medium && ` (${responseTimes.Medium})`}</option>
              <option value="2">High{responseTimes.High && ` (${responseTimes.High})`}</option>
              <option value="1">Critical{responseTimes.Critical && ` (${responseTimes.Critical})`}</option>
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="productId">Product (Optional)</label>
            <select
              id="productId"
              name="productId"
              value={formData.productId}
              onChange={handleChange}
              disabled={loading}
            >
              <option value="">-- Select a product --</option>
              {products.map((product) => (
                <option key={product.ProductID} value={product.ProductID}>
                  {product.ProductName} (v{product.ProductVersion})
                </option>
              ))}
            </select>
            {products.length === 0 && (
              <p style={{ color: '#94A3B8', fontSize: '12px', marginTop: '4px' }}>
                No products assigned to your company
              </p>
            )}
          </div>

          <div className="form-group">
            <label>Screenshots or files (optional)</label>
            <FilePicker files={files} onChange={setFiles} disabled={loading} />
          </div>

          <div style={{ display: 'flex', gap: '1rem' }}>
            <button 
              type="submit" 
              className="btn btn-primary"
              disabled={loading}
            >
              {loading ? 'Creating...' : 'Create Ticket'}
            </button>
            <button 
              type="button" 
              className="btn btn-secondary"
              onClick={() => navigate('/tickets')}
              disabled={loading}
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CreateTicket;
