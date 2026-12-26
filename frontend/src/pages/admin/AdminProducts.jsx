import React, { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../services/api';
import useAddressFilters from '../../hooks/useAddressFilters';
import useLoad from '../../hooks/useLoad';
import { notify } from '../../components/ui/Feedback';
import { TicketProblem } from '../../components/ui/TicketPageParts';
import { deleteProduct } from '../../services/adminDeleteService';
import { formatProduct } from '../../utils/ticketText';

export default function AdminProducts() {
  const navigate = useNavigate();
  const { data, problem, reload } = useLoad(['/products', '/admin/companies']);
  const { filters, setFilters } = useAddressFilters(['search', 'category', 'company']);
  const [deleting, setDeleting] = useState(null);
  const [products, companies] = data || [[], []];

  const isFiltered = Boolean(filters.search || filters.category);
  const search = filters.search.trim().toLowerCase();
  const categories = [...new Set(products.map((product) => product.Category).filter(Boolean))].sort();
  const shown = products.filter((product) =>
    `${product.ProductName} ${product.ProductVersion} ${product.TechStack || ''}`.toLowerCase().includes(search)
    && (!filters.category || product.Category === filters.category));

  const handleDelete = async (product) => {
    setDeleting(product.ProductID);
    if (await deleteProduct(product)) await reload();
    setDeleting(null);
  };

  return (
    <div className="admin-page">
      <div className="admin-page-header">
        <div>
          <h1 className="admin-page-title">Products</h1>
          <p className="admin-page-sub">
            {data ? `Showing ${shown.length} of ${products.length} products` : 'What your companies use'}
          </p>
        </div>
        <button type="button" className="ui-btn ui-btn-primary" onClick={() => navigate('/admin/products/new')}>
          Create product
        </button>
      </div>

      <div className="ticket-filters list-filters" role="search">
        <input type="search" className="ui-input" aria-label="Search products" placeholder="Search by name, version or technology"
          value={filters.search} onChange={(e) => setFilters({ search: e.target.value })} />
        <select className={`ui-input ticket-filter${filters.category ? ' is-active' : ''}`} aria-label="Category"
          value={filters.category} onChange={(e) => setFilters({ category: e.target.value })}>
          <option value="">All categories</option>
          {categories.map((category) => <option key={category}>{category}</option>)}
        </select>
        {isFiltered && (
          <button type="button" className="row-action" onClick={() => setFilters({ search: '', category: '' })}>
            Clear filters
          </button>
        )}
      </div>

      {problem && <TicketProblem problem={problem} onRetry={reload} />}
      {!problem && !data && <div className="ticket-list-message">Loading products...</div>}
      {data && shown.length === 0 && (
        <div className="ticket-list-message">{isFiltered ? 'No products match your search' : 'No products yet'}</div>
      )}

      {shown.length > 0 && (
        <div className="admin-table-container">
          <table className="ticket-table ticket-table-stack list-table">
            <thead>
              <tr>
                <th>Product</th><th>Version</th><th>Category</th><th>Built with</th>
                <th><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((product) => {
                const edit = () => navigate(`/admin/products/${product.ProductID}/edit`);
                return (
                  <tr key={product.ProductID} onClick={edit}>
                    <td className="ticket-cell">
                      <button type="button" className="ticket-title" onClick={(e) => { e.stopPropagation(); edit(); }}>
                        {product.ProductName}
                      </button>
                      {product.Description && <div className="ticket-meta">{product.Description}</div>}
                    </td>
                    <td className="nowrap">{product.ProductVersion}</td>
                    <td>{product.Category}</td>
                    <td>{product.TechStack}</td>
                    <td className="list-actions" onClick={(e) => e.stopPropagation()}>
                      <div className="row-actions">
                        <button type="button" className="row-action" aria-label={`Edit ${product.ProductName}`} onClick={edit}>
                          Edit
                        </button>
                        <button type="button" className="row-action row-action-danger" aria-label={`Delete ${product.ProductName}`}
                          disabled={deleting === product.ProductID} onClick={() => handleDelete(product)}>
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {products.length > 0 && (
        <section className="ticket-card product-companies">
          <h2><label htmlFor="product-company">Which products does a company use?</label></h2>
          <p className="ticket-meta">Its clients can choose these products when they raise a ticket.</p>
          <select id="product-company" className="ui-input" value={filters.company}
            onChange={(e) => setFilters({ company: e.target.value })}>
            <option value="">Choose a company</option>
            {companies.map(({ CompanyID, Name }) => <option key={CompanyID} value={CompanyID}>{Name}</option>)}
          </select>
          {filters.company && <CompanyProducts key={filters.company} companyId={filters.company} products={products} />}
        </section>
      )}
    </div>
  );
}

/** All products with a tick at those the company uses. Every tick is saved at once. */
function CompanyProducts({ companyId, products }) {
  const { data, problem, reload } = useLoad([`/products/company/${companyId}`]);
  const isSaving = useRef(false);

  if (problem) return <TicketProblem problem={problem} onRetry={reload} />;
  if (!data) return <div className="ticket-list-message">Loading...</div>;
  const used = new Set(data[0].map((product) => product.ProductID));

  const toggle = async (product) => {
    if (isSaving.current) return;
    isSaving.current = true;
    const url = `/products/company/${companyId}/assign/${product.ProductID}`;
    try {
      await (used.has(product.ProductID) ? api.delete(url) : api.post(url));
      notify.success(`${product.ProductName} was ${used.has(product.ProductID) ? 'removed' : 'added'}`);
    } catch (err) {
      notify.error(err?.response?.data?.message || 'Could not save this. Please try again.');
    }
    await reload();
    isSaving.current = false;
  };

  return (
    <fieldset className="check-list">
      <legend className="sr-only">Products of this company</legend>
      {products.map((product) => (
        <label key={product.ProductID} className={used.has(product.ProductID) ? 'is-selected' : ''}>
          <input type="checkbox" checked={used.has(product.ProductID)} onChange={() => toggle(product)} />
          <span>
            {formatProduct(product)}
            {product.Category && <span className="ticket-meta"> {product.Category}</span>}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
