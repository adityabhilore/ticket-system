/**
 * Files on a ticket. Mounted at /api/tickets/:ticketId/attachments.
 * Anyone who can open the ticket can see its files.
 */
const express = require('express');
const multer = require('multer');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const db = require('../config/database');
const { verifyToken } = require('../middleware/authMiddleware');
const { createNotification } = require('../services/inAppNotificationService');
const {
  addAttachment,
  getTicketAttachments,
  deleteAttachment,
  getAttachmentById,
} = require('../services/attachmentService');

const router = express.Router({ mergeParams: true });

const uploadDir = path.join(__dirname, '..', 'uploads', 'tickets');
fs.mkdirSync(uploadDir, { recursive: true });

const MAX_FILES = 5;
const MAX_FILE_MB = 10;

// The type comes from the extension, not from what the browser claims.
const FILE_TYPES = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.csv': 'text/csv',
  '.txt': 'text/plain',
  '.log': 'text/plain',
};

const getExtension = (name) => path.extname(name || '').toLowerCase();

const upload = multer({
  storage: multer.diskStorage({
    destination: uploadDir,
    filename: (req, file, cb) =>
      cb(null, `${crypto.randomBytes(16).toString('hex')}${getExtension(file.originalname)}`),
  }),
  limits: { fileSize: MAX_FILE_MB * 1024 * 1024, files: MAX_FILES },
  fileFilter: (req, file, cb) => {
    if (FILE_TYPES[getExtension(file.originalname)]) return cb(null, true);
    return cb(Object.assign(new Error('Unsupported file type'), { statusCode: 400 }));
  },
}).array('files', MAX_FILES);

const UPLOAD_ERRORS = {
  LIMIT_FILE_SIZE: `Each file can be up to ${MAX_FILE_MB} MB`,
  LIMIT_FILE_COUNT: `You can add up to ${MAX_FILES} files at a time`,
  LIMIT_UNEXPECTED_FILE: `You can add up to ${MAX_FILES} files at a time`,
};

const receiveFiles = (req, res, next) =>
  upload(req, res, (err) => {
    if (!err) return next();
    const message = UPLOAD_ERRORS[err.code] || (err.statusCode === 400 && err.message);
    if (!message) return next(err);
    return res.status(400).json({ success: false, message });
  });

const removeFile = (storedName) =>
  fs.promises.rm(path.join(uploadDir, path.basename(storedName)), { force: true }).catch((err) => {
    console.error('Could not remove attachment file:', err.message);
  });

const asyncRoute = (handler) => (req, res) =>
  handler(req, res).catch((err) => {
    console.error('Attachment error:', err);
    if (!res.headersSent) res.status(500).json({ success: false, message: 'Server error' });
  });

// Same rules as opening the ticket. Runs before any uploaded file is stored.
const loadTicket = async (req, res, next) => {
  try {
    const result = await db.query(
      `SELECT t.TicketID, t.Title, t.CompanyID, t.AssignedTo, t.CreatedBy, creator.Role AS CreatorRole
       FROM Tickets t
       LEFT JOIN Users creator ON creator.UserID = t.CreatedBy
       WHERE t.TicketID = ? AND IFNULL(t.IsDeleted, 0) = 0`,
      [req.params.ticketId]
    );
    const ticket = result.recordset[0];
    if (!ticket) return res.status(404).json({ success: false, message: 'Ticket not found' });

    const allowed =
      ['Admin', 'Manager'].includes(req.role) ||
      (req.role === 'Client' && ticket.CompanyID === req.companyId) ||
      (req.role === 'Engineer' && ticket.AssignedTo === req.userId);
    if (!allowed) return res.status(403).json({ success: false, message: 'Access denied' });

    req.ticket = ticket;
    return next();
  } catch (err) {
    return next(err);
  }
};

const loadAttachment = async (req) => {
  const attachment = await getAttachmentById(req.params.attachmentId);
  return attachment?.TicketID === req.ticket.TicketID ? attachment : null;
};

const canDelete = (req, attachment) =>
  req.role === 'Admin' || attachment.UploadedBy === req.userId;

const logAction = (req, action, fileName) =>
  db.query('INSERT INTO AuditLogs (TicketID, UserId, Action, NewValue) VALUES (?, ?, ?, ?)', [
    req.ticket.TicketID,
    req.userId,
    action,
    fileName,
  ]);

router.use(verifyToken, loadTicket);

router.get('/', asyncRoute(async (req, res) => {
  const attachments = await getTicketAttachments(req.ticket.TicketID);
  res.json({
    success: true,
    data: attachments.map(({ FilePath, ...attachment }) => ({
      ...attachment,
      CanDelete: canDelete(req, attachment),
    })),
  });
}));

router.post('/', receiveFiles, asyncRoute(async (req, res) => {
  const files = req.files || [];
  if (files.length === 0) {
    return res.status(400).json({ success: false, message: 'No file uploaded' });
  }

  const saved = [];
  try {
    for (const file of files) {
      // multer reads names as latin1, which breaks names in Hindi, Marathi and so on.
      const original = Buffer.from(file.originalname, 'latin1').toString('utf8');
      const extension = path.extname(original);
      const fileName = path.basename(original, extension).slice(0, 200) + extension;
      const id = await addAttachment(req.ticket.TicketID, fileName, file.filename, {
        uploadedBy: req.userId,
        mimeType: FILE_TYPES[getExtension(file.originalname)],
        fileSize: file.size,
      });
      saved.push({ id, fileName });
    }
  } catch (err) {
    // All or nothing: no rows without files, no files without rows.
    for (const { id } of saved) await deleteAttachment(id).catch(() => {});
    await Promise.all(files.map((file) => removeFile(file.filename)));
    throw err;
  }

  for (const { fileName } of saved) await logAction(req, 'Added attachment', fileName);

  // Tell the engineer and the client who raised the ticket, but not whoever added the files
  const { AssignedTo, CreatedBy, CreatorRole } = req.ticket;
  const recipients = new Set([AssignedTo, CreatorRole === 'Client' ? CreatedBy : null]);
  recipients.delete(req.userId);
  const what = saved.length === 1 ? 'A file was' : `${saved.length} files were`;
  for (const userId of recipients) {
    await createNotification({
      userId,
      ticketId: req.ticket.TicketID,
      type: 'attachment',
      title: 'New Attachment',
      message: `${what} added to ticket: ${req.ticket.Title}`,
    });
  }

  return res.status(201).json({ success: true, data: saved });
}));

router.get('/:attachmentId', asyncRoute(async (req, res) => {
  const notFound = () => res.status(404).json({ success: false, message: 'File not found' });
  const attachment = await loadAttachment(req);
  if (!attachment) return notFound();

  res.attachment(attachment.FileName);
  res.type(attachment.MimeType || 'application/octet-stream');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.sendFile(path.basename(attachment.FilePath), { root: uploadDir }, (err) => {
    if (err && !res.headersSent) {
      res.removeHeader('Content-Disposition');
      notFound();
    }
  });
}));

router.delete('/:attachmentId', asyncRoute(async (req, res) => {
  const attachment = await loadAttachment(req);
  if (!attachment) return res.status(404).json({ success: false, message: 'File not found' });
  if (!canDelete(req, attachment)) {
    return res.status(403).json({ success: false, message: 'Only the person who added a file or an Admin can delete it' });
  }

  await deleteAttachment(attachment.AttachmentID);
  await removeFile(attachment.FilePath);
  await logAction(req, 'Deleted attachment', attachment.FileName);
  return res.json({ success: true, message: 'File deleted' });
}));

module.exports = router;
