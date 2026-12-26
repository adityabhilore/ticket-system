const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const cron = require('node-cron');

// Load environment variables
dotenv.config();

// Import routes
const authRoutes = require('./routes/authRoutes');
const ticketRoutes = require('./routes/ticketRoutes');
const attachmentRoutes = require('./routes/attachmentRoutes');
const userRoutes = require('./routes/userRoutes');
const companyRoutes = require('./routes/companyRoutes');
const reportRoutes = require('./routes/reportRoutes');
const adminRoutes = require('./routes/adminRoutes');
const productRoutes = require('./routes/productRoutes');
const messagesRouter = require('./routes/messages');
const csatRoutes = require('./routes/csatRoutes');
const articleRoutes = require('./routes/articleRoutes');

// Import middleware
const { getAllowedOrigins } = require('./config/allowedOrigins');
const { errorHandler } = require('./middleware/errorHandler');

// Import jobs
const { startSLAMonitoring } = require('./jobs/slaMonitor');
const { processInboundEmails } = require('./services/emailProcessor');
const { isGmailAvailable } = require('./services/gmailService');
const { startRealtime, stopRealtime } = require('./services/realtime');

// Initialize Express app
const app = express();

// Behind Render's proxy in production: use the real client IP for rate limiting
if (process.env.NODE_ENV === 'production') {
  app.set('trust proxy', 1);
}

// Middleware
const allowedOrigins = getAllowedOrigins();
app.use(cors({ origin: allowedOrigins }));
app.use(express.json({ charset: 'utf-8' }));
app.use(express.urlencoded({ extended: true, charset: 'utf-8' }));

// Set UTF-8 charset for all responses
app.use((req, res, next) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  next();
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/tickets/:ticketId/attachments', attachmentRoutes);
app.use('/api/tickets', ticketRoutes);
app.use('/api/users', userRoutes);
app.use('/api/companies', companyRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/products', productRoutes);
app.use('/api/messages', messagesRouter);
app.use('/api/csat', csatRoutes);
app.use('/api/articles', articleRoutes);

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.status(200).json({ status: 'Server is running' });
});

// Error handling middleware
app.use(errorHandler);

// Start scheduled jobs
startSLAMonitoring();

// Poll Gmail inbox every 30 seconds
if (isGmailAvailable()) {
  cron.schedule('*/30 * * * * *', async () => {
    await processInboundEmails();
  });
  console.log('📧 Email polling started — checking every 30 seconds');
} else {
  console.log('📧 Email-to-ticket is off: set the GMAIL_* values in .env to turn it on');
}

// Start server
const PORT = parseInt(process.env.PORT) || 5000;
const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`✓ Server running on port ${PORT}`);
  console.log(`✓ Environment: ${process.env.NODE_ENV}`);
  console.log(`✓ Database: ${process.env.DB_DATABASE}`);
  console.log(`✓ Websites that can use the API: ${allowedOrigins.filter((origin) => typeof origin === 'string').join(', ')}`);
});
startRealtime(server);

// Handle port already in use
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n❌ Port ${PORT} is already in use. Trying alternate port...`);
    const newPort = PORT + 1;
    const newServer = app.listen(newPort, '0.0.0.0', () => {
      console.log(`✓ Server running on port ${newPort} instead`);
    });
    startRealtime(newServer);
    newServer.on('error', () => {
      console.error(`Port ${newPort} also in use. Please restart manually.`);
      process.exit(1);
    });
  } else {
    console.error('Server error:', err);
    process.exit(1);
  }
});

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\n⛔ Shutting down gracefully...');
  stopRealtime();
  server.close(() => {
    console.log('Server closed');
    process.exit(0);
  });
});
