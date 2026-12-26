import api from './api';

// Keep in step with backend/routes/attachmentRoutes.js
export const MAX_FILES = 5;
export const MAX_FILE_MB = 10;
export const FILE_EXTENSIONS = [
  '.jpg', '.jpeg', '.png', '.webp', '.gif', '.pdf', '.doc', '.docx',
  '.xls', '.xlsx', '.csv', '.txt', '.log',
];

/** Returns what is wrong with a file, or '' if it can be uploaded. */
export const getFileProblem = (file) => {
  const extension = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
  if (!FILE_EXTENSIONS.includes(extension)) return `${file.name}: this file type is not supported`;
  if (file.size > MAX_FILE_MB * 1024 * 1024) return `${file.name}: larger than ${MAX_FILE_MB} MB`;
  return '';
};

export const listAttachments = async (ticketId) =>
  (await api.get(`/tickets/${ticketId}/attachments`)).data.data;

export const uploadAttachments = (ticketId, files) => {
  const form = new FormData();
  files.forEach((file) => form.append('files', file));
  return api.post(`/tickets/${ticketId}/attachments`, form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
};

export const fetchAttachment = async (ticketId, attachmentId) =>
  (await api.get(`/tickets/${ticketId}/attachments/${attachmentId}`, { responseType: 'blob' })).data;

export const deleteAttachment = (ticketId, attachmentId) =>
  api.delete(`/tickets/${ticketId}/attachments/${attachmentId}`);
