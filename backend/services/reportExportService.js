/**
 * Builds the downloadable report, as an Excel workbook or a PDF.
 *
 * Every figure is worked out from one list of tickets, so the summary, the
 * tables and the ticket list in a file always agree with each other.
 */
const path = require('path');
const PDFDocument = require('pdfkit');
const writeExcelFile = require('write-excel-file/node').default;
const { query } = require('../config/database');

const HOUR = 36e5;
const DAY = 24 * HOUR;
const FONT_DIR = path.join(__dirname, '..', 'assets', 'fonts');
const PDF_TICKET_LIMIT = 50;
const NONE = '–';

/** Without a companyId the report covers every company; without days, all time. */
const loadReport = async ({ companyId = null, days = null }) => {
  const now = new Date();
  const [ticketResult, companyResult, engineerResult] = await Promise.all([
    query(
      `SELECT t.TicketID, t.Title, t.CompanyID, t.AssignedTo, t.CreatedAt, t.UpdatedAt, t.ResolvedAt, t.SLADeadline,
              s.Name AS StatusName, p.Name AS PriorityName, c.Name AS CompanyName,
              creator.Name AS CreatedByName, assignee.Name AS AssignedToName
       FROM Tickets t
       JOIN Status s ON t.StatusID = s.StatusID
       JOIN Priority p ON t.PriorityID = p.PriorityID
       JOIN Companies c ON t.CompanyID = c.CompanyID
       LEFT JOIN Users creator ON t.CreatedBy = creator.UserID
       LEFT JOIN Users assignee ON t.AssignedTo = assignee.UserID
       WHERE IFNULL(t.IsDeleted, 0) = 0
         AND IFNULL(c.IsDeleted, 0) = 0
         AND (? IS NULL OR t.CompanyID = ?)
         AND (? IS NULL OR t.CreatedAt >= ?)
       ORDER BY t.CreatedAt DESC, t.TicketID DESC`,
      [companyId, companyId, days, new Date(now.getTime() - (days || 0) * DAY)]
    ),
    query(
      `SELECT CompanyID, Name FROM Companies
       WHERE IFNULL(IsDeleted, 0) = 0 AND (? IS NULL OR CompanyID = ?)`,
      [companyId, companyId]
    ),
    companyId === null
      ? query("SELECT UserID, Name FROM Users WHERE Role = 'Engineer' AND IFNULL(IsDeleted, 0) = 0")
      : { 0: [] },
  ]);

  const tickets = ticketResult[0].map((ticket) => {
    const finished = ['Resolved', 'Closed'].includes(ticket.StatusName);
    const { SLADeadline: deadline } = ticket;
    return {
      ...ticket,
      finished,
      onTime: finished && Boolean(ticket.ResolvedAt && deadline) && ticket.ResolvedAt <= deadline,
      overdue: !finished && Boolean(deadline) && deadline < now,
    };
  });

  const count = (list) => {
    const finished = list.filter((ticket) => ticket.finished);
    const timed = finished.filter((ticket) => ticket.ResolvedAt);
    return {
      total: list.length,
      open: list.length - finished.length,
      finished: finished.length,
      overdue: list.filter((ticket) => ticket.overdue).length,
      onTime: finished.filter((ticket) => ticket.onTime).length,
      averageHours: timed.length
        ? timed.reduce((sum, ticket) => sum + (ticket.ResolvedAt - ticket.CreatedAt), 0) / timed.length / HOUR
        : null,
    };
  };
  const countPer = (rows, id, ticketKey) =>
    rows
      .map((row) => ({
        name: row.Name,
        ...count(tickets.filter((ticket) => ticket[ticketKey] === row[id])),
      }))
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));

  const allCompanies = companyId === null;
  return {
    now,
    days,
    allCompanies,
    scope: allCompanies ? 'All companies' : companyResult[0][0]?.Name || '',
    tickets,
    summary: count(tickets),
    companies: allCompanies ? countPer(companyResult[0], 'CompanyID', 'CompanyID') : [],
    engineers: countPer(engineerResult[0], 'UserID', 'AssignedTo'),
  };
};

/** Control characters are not allowed in Excel files and have no shape in a PDF. */
const clean = (text) =>
  // eslint-disable-next-line no-control-regex
  String(text ?? '').replace(/[\u0000-\u001f\u007f\ufffe\uffff]+/g, ' ').toWellFormed().trim();

const periodText = ({ days }) => (days ? `Tickets raised in the last ${days} days` : 'All tickets to date');

/** Excel has no time zones: give it a date whose UTC parts are the reader's local time. */
const toWallClock = (timeZone) => {
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric',
  });
  return (date) => {
    const part = Object.fromEntries(format.formatToParts(date).map(({ type, value }) => [type, Number(value)]));
    return new Date(Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute, part.second));
  };
};

// ---------------------------------------------------------------- Excel

const createExcel = async (report, timeZone) => {
  const localTime = toWallClock(timeZone);
  const text = (value, style) => ({ value: clean(value), type: String, ...style });
  const number = (value, format = '0') =>
    value === null ? text(NONE, { align: 'right' }) : { value, type: Number, format };
  const date = (value) =>
    value ? { value: localTime(value), type: Date, format: 'dd mmm yyyy hh:mm' } : null;
  const share = (part, whole) => number(whole ? part / whole : null, '0%');

  /** columns: [heading, width, cell(row)] */
  const tableSheet = (sheet, columns, rows) => ({
    sheet,
    columns: columns.map(([, width]) => ({ width })),
    stickyRowsCount: 1,
    autoFilter: { from: { row: 1, column: 1 }, to: { row: rows.length + 1, column: columns.length } },
    orientation: 'landscape',
    data: [
      columns.map(([heading]) => text(heading, { fontWeight: 'bold', color: '#FFFFFF', backgroundColor: '#4F46E5' })),
      ...rows.map((row) => columns.map(([, , cell]) => cell(row))),
    ],
  });

  const { summary } = report;
  const label = (value) => text(value, { fontWeight: 'bold' });
  const countColumns = [
    ['Tickets', 12, (row) => number(row.total)],
    ['Open', 12, (row) => number(row.open)],
    ['Resolved or closed', 20, (row) => number(row.finished)],
    ['Overdue', 12, (row) => number(row.overdue)],
    ['Finished on time', 18, (row) => share(row.onTime, row.finished)],
  ];

  const sheets = [
    {
      sheet: 'Summary',
      columns: [{ width: 30 }, { width: 40 }],
      data: [
        [text('Ticket report', { fontWeight: 'bold', fontSize: 16 })],
        [label('Company'), text(report.scope)],
        [label('Period'), text(periodText(report))],
        [label('Created'), { ...date(report.now), align: 'left' }],
        [label('Time zone'), text(timeZone)],
        [],
        [label('Total tickets'), number(summary.total)],
        [label('Open'), number(summary.open)],
        [label('Resolved or closed'), number(summary.finished)],
        [label('Overdue now'), number(summary.overdue)],
        [label('Finished on time'), share(summary.onTime, summary.finished)],
        [label('Average hours to finish'), number(summary.averageHours, '0.0')],
      ],
    },
  ];
  if (report.allCompanies) {
    sheets.push(
      tableSheet('Companies', [['Company', 32, (row) => text(row.name)], ...countColumns], report.companies),
      tableSheet('Engineers', [['Engineer', 32, (row) => text(row.name)], ...countColumns], report.engineers)
    );
  }
  sheets.push(
    tableSheet('Tickets', [
      ['Ticket', 10, (row) => number(row.TicketID)],
      ['Title', 50, (row) => text(row.Title)],
      ['Company', 26, (row) => text(row.CompanyName)],
      ['Status', 14, (row) => text(row.StatusName)],
      ['Priority', 12, (row) => text(row.PriorityName)],
      ['Raised by', 22, (row) => text(row.CreatedByName)],
      ['Assigned to', 22, (row) => text(row.AssignedToName)],
      ['Created', 20, (row) => date(row.CreatedAt)],
      ['Due', 20, (row) => date(row.SLADeadline)],
      ['Solved', 20, (row) => date(row.ResolvedAt)],
      ['Last updated', 20, (row) => date(row.UpdatedAt)],
      ['Overdue', 12, (row) => text(row.overdue ? 'Yes' : 'No')],
      ['Finished on time', 18, (row) => text(row.finished ? (row.onTime ? 'Yes' : 'No') : '')],
    ], report.tickets)
  );
  return writeExcelFile(sheets).toBuffer();
};

// ------------------------------------------------------------------ PDF

const INK = '#1E293B';
const MUTED = '#64748B';
const LINE = '#E2E8F0';
const BRAND = '#4F46E5';
const ALERT = '#DC2626';
const ROW_HEIGHT = 20;

const createPdf = (report, timeZone) => new Promise((resolve, reject) => {
  const doc = new PDFDocument({
    size: 'A4', layout: 'landscape', margin: 40, bufferPages: true,
    info: { Title: 'Ticket report', Creator: 'TicketDesk' },
  });
  const chunks = [];
  doc.on('data', (chunk) => chunks.push(chunk));
  doc.on('end', () => resolve(Buffer.concat(chunks)));
  doc.on('error', reject);

  doc.registerFont('regular', path.join(FONT_DIR, 'Mukta-Regular.ttf'));
  doc.registerFont('bold', path.join(FONT_DIR, 'Mukta-Bold.ttf'));

  const { left, top } = doc.page.margins;
  const width = doc.page.width - left * 2;
  const bottom = doc.page.height - 60; // keeps the page number clear
  let y = top;

  const percent = (part, whole) => (whole ? `${Math.round((part / whole) * 100)}%` : NONE);
  const dateFormat = new Intl.DateTimeFormat('en-GB', { timeZone, day: '2-digit', month: 'short', year: 'numeric' });
  const timeFormat = new Intl.DateTimeFormat('en-GB', { timeZone, dateStyle: 'medium', timeStyle: 'short' });
  const day = (value) => (value ? dateFormat.format(value) : NONE);

  /** One line of text, shortened with … when it does not fit. */
  const write = (value, x, lineY, { font = 'regular', size = 9, color = INK, maxWidth = width, align = 'left' } = {}) => {
    doc.font(font).fontSize(size).fillColor(color);
    let line = clean(value);
    if (doc.widthOfString(line) > maxWidth) {
      // Cut between whole letters, so a Hindi or Marathi letter keeps its signs
      const letters = Array.from(new Intl.Segmenter().segment(line), ({ segment }) => segment);
      let low = 0;
      let high = letters.length;
      while (low < high) {
        const middle = Math.ceil((low + high) / 2);
        if (doc.widthOfString(`${letters.slice(0, middle).join('')}…`) <= maxWidth) low = middle;
        else high = middle - 1;
      }
      line = `${letters.slice(0, low).join('').trimEnd()}…`;
    }
    const offset = align === 'right' ? maxWidth - doc.widthOfString(line) : 0;
    doc.text(line, x + offset, lineY, { lineBreak: false });
  };

  const newPage = () => {
    doc.addPage();
    y = top;
  };

  /** columns: [heading, share of the width, cell(row), options(row)] */
  const table = (title, note, columns, rows) => {
    const shares = columns.reduce((sum, [, size]) => sum + size, 0);
    const drawRow = (cells) => {
      let x = left;
      columns.forEach(([, size], index) => {
        const cellWidth = (size / shares) * width;
        const { value, ...options } = cells[index];
        write(value, x + 6, y + 3, { maxWidth: cellWidth - 12, ...options });
        x += cellWidth;
      });
      y += ROW_HEIGHT;
    };
    const drawHeading = () => {
      doc.rect(left, y, width, ROW_HEIGHT).fill(BRAND);
      drawRow(columns.map(([heading, , , options]) => ({
        value: heading, font: 'bold', color: '#FFFFFF', align: options?.().align,
      })));
    };

    // Keep the title together with the heading and at least one row
    if (y + 32 + ROW_HEIGHT * 2 > bottom) newPage();
    write(title, left, y, { font: 'bold', size: 13 });
    if (note) write(note, left, y + 3, { color: MUTED, align: 'right' });
    y += 26;
    drawHeading();
    if (rows.length === 0) {
      write('Nothing to show', left + 6, y + 3, { color: MUTED });
      y += ROW_HEIGHT;
    }
    rows.forEach((row) => {
      if (y + ROW_HEIGHT > bottom) {
        newPage();
        drawHeading();
      }
      drawRow(columns.map(([, , cell, options]) => ({ value: cell(row), ...options?.(row) })));
      doc.moveTo(left, y).lineTo(left + width, y).lineWidth(0.5).strokeColor(LINE).stroke();
    });
    y += 22;
  };

  write('Ticket report', left, y, { font: 'bold', size: 22 });
  y += 34;
  write(`${report.scope}  ·  ${periodText(report)}  ·  Created ${timeFormat.format(report.now)} (${timeZone})`,
    left, y, { size: 10, color: MUTED });
  y += 26;

  const { summary } = report;
  const tiles = [
    ['Total tickets', summary.total],
    ['Open', summary.open],
    ['Resolved or closed', summary.finished],
    ['Overdue now', summary.overdue, summary.overdue > 0 ? ALERT : INK],
    ['Finished on time', percent(summary.onTime, summary.finished)],
    ['Average time to finish', summary.averageHours === null ? NONE : `${summary.averageHours.toFixed(1)} h`],
  ];
  const gap = 10;
  const tileWidth = (width - gap * (tiles.length - 1)) / tiles.length;
  tiles.forEach(([name, value, color = INK], index) => {
    const x = left + index * (tileWidth + gap);
    doc.roundedRect(x, y, tileWidth, 58, 6).lineWidth(1).strokeColor(LINE).stroke();
    write(name, x + 10, y + 7, { color: MUTED, maxWidth: tileWidth - 20 });
    write(value, x + 10, y + 22, { font: 'bold', size: 18, color, maxWidth: tileWidth - 20 });
  });
  y += 80;

  const right = () => ({ align: 'right' });
  const countColumns = [
    ['Tickets', 1, (row) => row.total, right],
    ['Open', 1, (row) => row.open, right],
    ['Resolved or closed', 1.4, (row) => row.finished, right],
    ['Overdue', 1, (row) => row.overdue, (row) => ({ align: 'right', color: row?.overdue ? ALERT : INK })],
    ['Finished on time', 1.4, (row) => percent(row.onTime, row.finished), right],
  ];
  if (report.allCompanies) {
    table('Companies', '', [['Company', 4, (row) => row.name], ...countColumns], report.companies);
    table('Engineers', '', [['Engineer', 4, (row) => row.name], ...countColumns], report.engineers);
  }

  const shown = report.tickets.slice(0, PDF_TICKET_LIMIT);
  table(
    'Tickets',
    shown.length < report.tickets.length
      ? `Newest ${shown.length} of ${report.tickets.length}. The Excel file has all of them.`
      : '',
    [
      ['Ticket', 0.8, (row) => `#${row.TicketID}`],
      ['Title', 4, (row) => row.Title],
      ...(report.allCompanies ? [['Company', 2, (row) => row.CompanyName]] : []),
      ['Status', 1.2, (row) => row.StatusName],
      ['Priority', 1, (row) => row.PriorityName],
      ['Assigned to', 1.6, (row) => row.AssignedToName || NONE],
      ['Created', 1.2, (row) => day(row.CreatedAt)],
      ['Due', 1.2, (row) => day(row.SLADeadline), (row) => ({ color: row?.overdue ? ALERT : INK })],
    ],
    shown
  );

  const pages = doc.bufferedPageRange().count;
  for (let index = 0; index < pages; index += 1) {
    doc.switchToPage(index);
    write(`Page ${index + 1} of ${pages}`, left, doc.page.height - 58, { size: 8, color: MUTED, align: 'right' });
  }
  doc.end();
});

module.exports = { loadReport, createExcel, createPdf };
