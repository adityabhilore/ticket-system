import React from 'react';

export default function RoleBadge({ role }) {
  return <span className={`admin-badge admin-badge-${role.toLowerCase()}`}>{role}</span>;
}
