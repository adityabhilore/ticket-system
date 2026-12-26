/** The Raise a ticket form stores the issue type as the first line of the description. */
export const addIssueType = (issueType, text) =>
  (issueType ? `[Issue Type: ${issueType}]\n\n${text}` : text);

export const splitIssueType = (description) => {
  const [line, issueType] = (description || '').match(/^\[Issue Type: (.+)\]\s*/) || [''];
  return { issueType, text: (description || '').slice(line.length) };
};

export const formatDate = (value, withTime) =>
  new Date(value).toLocaleString('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric',
    ...(withTime && { hour: '2-digit', minute: '2-digit' }),
  });

export const formatProduct = ({ ProductName, ProductVersion }) =>
  [ProductName, ProductName && ProductVersion && `v${ProductVersion}`].filter(Boolean).join(' ');
