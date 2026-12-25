import React, { useEffect, useState } from 'react';
import api from '../services/api';

const fetchFile = async (fileUrl) => {
  const fileName = String(fileUrl).split('/').pop();
  const res = await api.get(`/messages/files/${encodeURIComponent(fileName)}`, {
    responseType: 'blob',
  });
  return res.data;
};

/**
 * Chat file. Files need a login, so they are fetched with the token
 * instead of being linked to directly.
 */
export default function ChatAttachment({ attachment, linkColor }) {
  const { fileUrl, fileName, fileMime } = attachment;
  const label = fileName || 'Attachment';
  const isImage = String(fileMime || '').startsWith('image/');
  const [imageSrc, setImageSrc] = useState('');
  const [failed, setFailed] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!isImage) return undefined;

    let cancelled = false;
    let objectUrl = '';
    setFailed(false);
    fetchFile(fileUrl)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setImageSrc(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [fileUrl, isImage]);

  const handleDownload = async () => {
    setDownloading(true);
    setFailed(false);
    try {
      const objectUrl = URL.createObjectURL(await fetchFile(fileUrl));
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = label;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (err) {
      setFailed(true);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div>
      {isImage && imageSrc ? (
        <img
          src={imageSrc}
          alt={label}
          style={{ maxWidth: '240px', borderRadius: '8px', display: 'block' }}
        />
      ) : (
        <div style={{ fontSize: '14px' }}>📎 {label}</div>
      )}
      <button
        type="button"
        onClick={handleDownload}
        disabled={downloading}
        style={{
          background: 'none',
          border: 'none',
          padding: 0,
          cursor: 'pointer',
          textDecoration: 'underline',
          color: linkColor,
          fontSize: '12px',
        }}
      >
        {downloading ? 'Downloading...' : 'Download file'}
      </button>
      {failed && <div style={{ fontSize: '12px' }}>Could not load this file</div>}
    </div>
  );
}
