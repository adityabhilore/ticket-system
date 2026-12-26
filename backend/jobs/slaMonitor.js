const cron = require('node-cron');
const { markOverdueTickets } = require('../services/ticketService');
const { sendSlaAlerts } = require('../services/slaAlertService');

/**
 * Start SLA monitoring. Runs every 5 minutes: a Critical ticket only has a few
 * hours, so an hourly check could miss its warnings.
 */
const startSLAMonitoring = () => {
  cron.schedule('*/5 * * * *', async () => {
    try {
      const alerts = await sendSlaAlerts();
      const marked = await markOverdueTickets();
      if (alerts || marked) {
        console.log(`✓ SLA check: ${alerts} alerts raised, ${marked} more tickets marked overdue`);
      }
    } catch (err) {
      console.error('✗ SLA monitoring job error:', err.message);
    }
  });

  console.log('✓ SLA monitoring job started');
};

module.exports = {
  startSLAMonitoring,
};
