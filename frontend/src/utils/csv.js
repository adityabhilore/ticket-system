/** Excel runs a cell that starts with one of these as a formula, and clients can write ticket titles. */
const asText = (value) => {
  const text = String(value ?? '');
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
};

/** Downloads rows of cells as a CSV file. */
export default function downloadCsv(rows, fileName) {
  const csv = rows.map((row) => row.map((cell) => `"${asText(cell).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  // Excel needs the mark at the start to read letters such as é and →
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
