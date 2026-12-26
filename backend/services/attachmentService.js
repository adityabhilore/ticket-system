const { query } = require('../config/database');

const COLUMNS = `a.AttachmentID, a.TicketID, a.FileName, a.FilePath, a.MimeType, a.FileSize,
  a.UploadedBy, a.CreatedAt, u.Name AS UploadedByName`;

/**
 * Add attachment to ticket. `filePath` is the stored file's name.
 */
const addAttachment = async (ticketId, fileName, filePath, { uploadedBy, mimeType, fileSize } = {}) => {
  const result = await query(
    `INSERT INTO Attachments (TicketID, FileName, FilePath, UploadedBy, MimeType, FileSize, CreatedAt)
     VALUES (?, ?, ?, ?, ?, ?, NOW())`,
    [ticketId, fileName, filePath, uploadedBy ?? null, mimeType ?? null, fileSize ?? null]
  );

  return result[0].insertId;
};

/**
 * Get attachments for ticket, oldest first
 */
const getTicketAttachments = async (ticketId) => {
  const result = await query(
    `SELECT ${COLUMNS}
     FROM Attachments a
     LEFT JOIN Users u ON u.UserID = a.UploadedBy
     WHERE a.TicketID = ?
     ORDER BY a.AttachmentID`,
    [ticketId]
  );

  return result[0] || [];
};

/**
 * Delete attachment
 */
const deleteAttachment = async (attachmentId) => {
  const result = await query(
    `DELETE FROM Attachments WHERE AttachmentID = ?`,
    [attachmentId]
  );

  return result[0] && result[0].affectedRows > 0;
};

/**
 * Get attachment by ID
 */
const getAttachmentById = async (attachmentId) => {
  const result = await query(
    `SELECT ${COLUMNS}
     FROM Attachments a
     LEFT JOIN Users u ON u.UserID = a.UploadedBy
     WHERE a.AttachmentID = ?`,
    [attachmentId]
  );

  return result[0][0] || null;
};

module.exports = {
  addAttachment,
  getTicketAttachments,
  deleteAttachment,
  getAttachmentById,
};
