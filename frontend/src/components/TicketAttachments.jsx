import React, { useCallback, useEffect, useState } from 'react';
import FilePicker, { formatFileSize } from './ui/FilePicker';
import { confirmAction, notify } from './ui/Feedback';
import useLiveData from '../hooks/useLiveData';
import {
  deleteAttachment, fetchAttachment, listAttachments, uploadAttachments,
} from '../services/attachmentService';

/** Small picture. Files need a login, so it is fetched with the token. */
function Thumbnail({ ticketId, file }) {
  const [src, setSrc] = useState('');

  useEffect(() => {
    let cancelled = false;
    let objectUrl = '';
    fetchAttachment(ticketId, file.AttachmentID)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [ticketId, file.AttachmentID]);

  return src ? <img className="ui-file-thumb" src={src} alt="" /> : null;
}

export default function TicketAttachments({ ticketId, canAdd, note }) {
  const [files, setFiles] = useState([]);
  const [failed, setFailed] = useState(false);
  const [chosen, setChosen] = useState([]);
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    try {
      setFiles(await listAttachments(ticketId));
      setFailed(false);
    } catch (err) {
      setFailed(true);
    }
  }, [ticketId]);

  useLiveData(load, ['notifications:changed']);

  // Not every change sends a notification, so also catch up on returning to this tab
  useEffect(() => {
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, [load]);

  const handleUpload = async () => {
    setUploading(true);
    try {
      await uploadAttachments(ticketId, chosen);
      setChosen([]);
      notify.success(chosen.length === 1 ? 'File added' : 'Files added');
      await load();
    } catch (err) {
      notify.error(err?.response?.data?.message || 'Could not upload the files');
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = async (file) => {
    try {
      const objectUrl = URL.createObjectURL(await fetchAttachment(ticketId, file.AttachmentID));
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = file.FileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (err) {
      notify.error('Could not download this file');
    }
  };

  const handleDelete = async (file) => {
    const confirmed = await confirmAction({
      title: 'Delete this file?',
      message: `${file.FileName} will be removed from the ticket for everyone.`,
      confirmLabel: 'Delete file',
    });
    if (!confirmed) return;
    try {
      await deleteAttachment(ticketId, file.AttachmentID);
      await load();
    } catch (err) {
      notify.error(err?.response?.data?.message || 'Could not delete this file');
    }
  };

  return (
    <section className="ui-attachments">
      <h2>Attachments ({files.length})</h2>
      {failed && <p className="ui-files-hint">Could not load the files. Refresh the page to try again.</p>}
      {!failed && files.length === 0 && <p className="ui-files-hint">No files yet.</p>}
      {files.length > 0 && (
        <ul className="ui-files">
          {files.map((file) => (
            <li key={file.AttachmentID} className="ui-file">
              {file.MimeType?.startsWith('image/') && <Thumbnail ticketId={ticketId} file={file} />}
              <span className="ui-file-name">
                {file.FileName}
                <span className="ui-file-meta">
                  {[
                    formatFileSize(file.FileSize),
                    file.UploadedByName,
                    new Date(file.CreatedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
                  ].filter(Boolean).join(' · ')}
                </span>
              </span>
              <button type="button" className="ui-file-action" onClick={() => handleDownload(file)}
                aria-label={`Download ${file.FileName}`}>
                Download
              </button>
              {file.CanDelete && (
                <button type="button" className="ui-file-action ui-file-delete" onClick={() => handleDelete(file)}
                  aria-label={`Delete ${file.FileName}`}>
                  Delete
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canAdd && (
        <div className="ui-attachments-add">
          <FilePicker files={chosen} onChange={setChosen} disabled={uploading} />
          {note && <p className="ui-files-hint">{note}</p>}
          {chosen.length > 0 && (
            <button type="button" className="ui-btn ui-btn-primary" onClick={handleUpload} disabled={uploading}>
              {uploading ? 'Uploading...' : 'Upload'}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
