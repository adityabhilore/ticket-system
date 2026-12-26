import React, { useRef } from 'react';
import { notify } from './Feedback';
import {
  FILE_EXTENSIONS, MAX_FILES, MAX_FILE_MB, getFileProblem,
} from '../../services/attachmentService';

export const formatFileSize = (bytes) => {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

/** Choose files to send later. The parent keeps the list. */
export default function FilePicker({ files, onChange, disabled }) {
  const inputRef = useRef(null);

  const addFiles = (event) => {
    const chosen = Array.from(event.target.files);
    event.target.value = ''; // lets the same file be chosen again after removing it
    const problems = chosen.map(getFileProblem).filter(Boolean);
    if (problems.length > 0) notify.error(problems.join('. '));

    const next = [...files, ...chosen.filter((file) => !getFileProblem(file))];
    if (next.length > MAX_FILES) notify.error(`You can add up to ${MAX_FILES} files at a time`);
    onChange(next.slice(0, MAX_FILES));
  };

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        multiple
        hidden
        accept={FILE_EXTENSIONS.join(',')}
        onChange={addFiles}
      />
      {files.length > 0 && (
        <ul className="ui-files">
          {files.map((file, index) => (
            <li key={`${file.name}-${index}`} className="ui-file">
              <span className="ui-file-name">{file.name}</span>
              <span className="ui-file-meta">{formatFileSize(file.size)}</span>
              <button
                type="button"
                className="ui-file-action"
                aria-label={`Remove ${file.name}`}
                disabled={disabled}
                onClick={() => onChange(files.filter((_, i) => i !== index))}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        className="ui-btn"
        disabled={disabled || files.length >= MAX_FILES}
        onClick={() => inputRef.current.click()}
      >
        Choose files
      </button>
      <p className="ui-files-hint">
        Images, PDF, Word, Excel or text. Up to {MAX_FILES} files at a time, {MAX_FILE_MB} MB each.
      </p>
    </div>
  );
}
