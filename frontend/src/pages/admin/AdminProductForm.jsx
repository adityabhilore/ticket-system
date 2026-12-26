import React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api from '../../services/api';
import useForm from '../../hooks/useForm';
import useGoBack from '../../hooks/useGoBack';
import useLoad from '../../hooks/useLoad';
import Field from '../../components/ui/Field';
import { notify } from '../../components/ui/Feedback';
import { BackButton, TicketProblem } from '../../components/ui/TicketPageParts';

/** Creates a product, or edits the one in the address. */
export default function AdminProductForm() {
  const { id } = useParams();
  const goBack = useGoBack('/admin/products');

  return (
    <div className="admin-page form-page">
      <BackButton onClick={goBack}>Back</BackButton>
      <div className="admin-page-header">
        <div>
          <h1 className="admin-page-title">{id ? 'Edit product' : 'Create product'}</h1>
          <p className="admin-page-sub">Clients choose a product when they raise a ticket</p>
        </div>
      </div>
      {id ? <EditProduct key={id} id={id} goBack={goBack} /> : <ProductForm goBack={goBack} />}
    </div>
  );
}

function EditProduct({ id, goBack }) {
  const { data, problem, reload } = useLoad([`/products/${id}`], 'This product does not exist or was deleted.');
  if (problem) return <TicketProblem problem={problem} onRetry={reload} />;
  if (!data) return <div className="ticket-list-message">Loading...</div>;
  return <ProductForm product={data[0]} goBack={goBack} />;
}

function ProductForm({ product, goBack }) {
  const navigate = useNavigate();
  const { field, failure, saving, formProps } = useForm({
    initial: {
      productName: product?.ProductName || '',
      productVersion: product?.ProductVersion || '',
      category: product?.Category || '',
      techStack: product?.TechStack || '',
      description: product?.Description || '',
    },
    getErrors: ({ productName, productVersion }) => ({
      ...(!productName.trim() && { productName: 'Please write the product name.' }),
      ...(!productVersion.trim() && { productVersion: 'Please write the version.' }),
    }),
    save: async (form) => {
      const details = Object.fromEntries(Object.entries(form).map(([key, value]) => [key, value.trim()]));
      if (product) {
        await api.put(`/products/${product.ProductID}`, details);
        notify.success('Changes saved');
        goBack();
      } else {
        await api.post('/products', details);
        notify.success(`${details.productName} was created. Now choose the companies that use it.`);
        navigate('/admin/products', { replace: true });
      }
    },
  });

  return (
    <form className="ticket-card ticket-form" {...formProps}>
      <div className="ticket-form-row">
        <Field label="Product name" maxLength={255} autoComplete="off" {...field('productName')} />
        <Field label="Version" maxLength={50} placeholder="1.0.0" autoComplete="off" {...field('productVersion')} />
      </div>
      <div className="ticket-form-row">
        <Field label={<>Category <span>(optional)</span></>} maxLength={100} placeholder="Web, mobile, desktop" {...field('category')} />
        <Field label={<>Built with <span>(optional)</span></>} maxLength={255} placeholder="React, Node.js, MySQL" {...field('techStack')} />
      </div>
      <Field label={<>Description <span>(optional)</span></>} multiline rows={4} {...field('description')} />
      {failure && <p className="field-error" role="alert">{failure}</p>}
      <div className="ticket-form-actions">
        <button type="button" className="ui-btn" disabled={saving} onClick={goBack}>Cancel</button>
        <button type="submit" className="ui-btn ui-btn-primary" disabled={saving}>
          {saving ? 'Saving...' : product ? 'Save changes' : 'Create product'}
        </button>
      </div>
    </form>
  );
}
