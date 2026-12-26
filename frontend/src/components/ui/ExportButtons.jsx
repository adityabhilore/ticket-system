import React, { useState } from 'react';
import { exportReport } from '../../services/reportService';
import { notify } from './Feedback';

const FORMATS = [
  { format: 'xlsx', label: 'Excel' },
  { format: 'pdf', label: 'PDF' },
];

/** Download the report as Excel or PDF. `days` limits it to recent tickets. */
export default function ExportButtons({ days }) {
  const [busy, setBusy] = useState(null);

  const handleExport = async (format) => {
    setBusy(format);
    try {
      const objectUrl = URL.createObjectURL(await exportReport(format, days));
      const link = document.createElement('a');
      link.href = objectUrl;
      // en-CA writes the local date as 2026-01-31
      link.download = `ticket-report-${new Date().toLocaleDateString('en-CA')}.${format}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (err) {
      notify.error('Could not create the report. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="page-actions">
      {FORMATS.map(({ format, label }) => (
        <button key={format} type="button" className="ui-btn" disabled={busy !== null}
          onClick={() => handleExport(format)} aria-label={`Download report as ${label}`}>
          {busy === format ? 'Preparing...' : `Download ${label}`}
        </button>
      ))}
    </div>
  );
}
