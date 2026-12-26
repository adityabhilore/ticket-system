import api from './api';
import { confirmAction, notify } from '../components/ui/Feedback';

/** Asks first. Resolves to true when it was deleted. */
const askAndDelete = async (url, name, question) => {
  if (!(await confirmAction({ title: `Delete ${name.trim()}?`, ...question }))) return false;
  try {
    await api.delete(url);
    notify.success(`${name.trim()} was deleted`);
    return true;
  } catch (err) {
    notify.error(err?.response?.data?.message || `Could not delete ${name.trim()}`);
    return false;
  }
};

export const deleteUser = ({ UserID, Name }) =>
  askAndDelete(`/admin/users/${UserID}`, Name, {
    message: 'They will no longer be able to sign in.',
    confirmLabel: 'Delete user',
  });

/** `users` are the users of this company, who are deleted with it. */
export const deleteCompany = ({ CompanyID, Name }, users) => {
  const people = { 0: '', 1: 'Its user will be deleted too and can no longer sign in. ' }[users.length]
    ?? `Its ${users.length} users will be deleted too and can no longer sign in. `;
  return askAndDelete(`/admin/companies/${CompanyID}`, Name, {
    message: `${people}Its tickets will no longer be shown. This cannot be undone.`,
    confirmLabel: 'Delete company',
  });
};

export const deleteProduct = ({ ProductID, ProductName }) =>
  askAndDelete(`/products/${ProductID}`, ProductName, {
    message: 'Clients can no longer choose it for a ticket. This cannot be undone.',
    confirmLabel: 'Delete product',
  });

/** The server refuses to delete an Admin, and deleting their company would delete them with it. */
export const isProtected = (users) => users.some((user) => user.Role === 'Admin');
