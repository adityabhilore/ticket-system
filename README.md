# TicketDesk: Multi-Company Ticketing System

TicketDesk is a support desk for a service provider that looks after several client companies. Clients raise tickets, engineers solve them, managers watch the deadlines, and admins run the system. Each client company sees only its own tickets.

## Contents

- [Features](#features)
- [User roles](#user-roles)
- [How a ticket moves](#how-a-ticket-moves)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Environment variables](#environment-variables)
- [Email setup](#email-setup)
- [Running the tests](#running-the-tests)
- [Project structure](#project-structure)
- [Database](#database)
- [API overview](#api-overview)
- [Live updates](#live-updates)
- [Going live](#going-live)
- [Troubleshooting](#troubleshooting)
- [Contributing](#contributing)

## Features

**Tickets**
- Tickets have a priority, a status, a deadline, files and a full activity log
- New tickets go to the engineer with the fewest open tickets, taking turns when there is a tie
- Staff can write public replies or internal notes that the client never sees
- Search and filters cover every ticket: number, title, status, priority, company, engineer, date and overdue
- Clients can rate a resolved or closed ticket from 1 to 5 stars

**Deadlines (SLA)**
- Each priority has its own number of hours, which an Admin can change
- Warnings go out at 75%, 90% and 100% of the allowed time, each to more senior people

**Communication**
- One-to-one chat with file sharing
- In-app notifications and email
- Chat messages and notifications appear live, without refreshing the page
- Clients can create tickets, and reply to them, by email (needs Gmail setup)

**Knowledge base**
- Staff write help articles, or start one from a solved ticket
- Clients see matching articles while they write a new ticket

**Reports**
- Dashboards and reports for Admins, Managers and Clients
- Download as Excel or PDF, including Hindi and Marathi text

## User roles

| | Client | Engineer | Manager | Admin |
|---|---|---|---|---|
| Opens at | `/client` | `/dashboard` | `/dashboard` | `/admin` |
| Tickets they see | Their company's | Assigned to them | All | All |
| Raise a ticket | Yes | – | – | – |
| Reply to a ticket | Yes | Yes | Yes | Yes |
| Read and write internal notes | – | Yes | Yes | Yes |
| Change a ticket's status | – | Their own tickets | Yes | – |
| Reassign or delete a ticket | – | – | – | Yes |
| Write help articles | – | Yes | Yes | Yes |
| Reports and export | Their company | – | All companies | All companies |
| Manage users, companies, products and SLA hours | – | – | – | Yes |
| Audit logs | – | – | – | Yes |

The table shows what each role can do on screen. Everyone also has chat, notifications and help articles.

## How a ticket moves

```
Open → In Progress → Resolved → Closed
          ↕              ↓          ↓
       On Hold        Reopened (back to work)
```

1. A client raises a ticket. It gets a deadline from its priority and is assigned to an engineer, which sets it to **In Progress**. If no engineer is available, it stays **Open**.
2. The engineer and client talk on the ticket. **On Hold** means the team is waiting for information.
3. When the ticket is **Resolved** or **Closed**, the client is emailed a link to confirm it or reopen it. The link works for 7 days. While it is **Resolved**, the client who raised it can also answer on the ticket page: "Yes, it is fixed" closes it, and "No, reopen it" asks what is still wrong and tells the engineer and Managers.
4. On a closed ticket, staff can only add internal notes.

The default hours for each priority are:

| Priority | Hours to resolve |
|---|---|
| Critical | 3 |
| High | 8 |
| Medium | 24 |
| Low | 48 |

Changing the hours only affects tickets raised or reopened afterwards.

When a Resolved or Closed ticket is reopened, it gets a new deadline with the full hours of its priority, and the warnings below start again.

A job runs every 5 minutes and sends these warnings. Each one is sent once per deadline, and none are sent while a ticket is On Hold, Resolved or Closed.

| Time used | Who is warned |
|---|---|
| 75% | The engineer |
| 90% | The engineer and Managers |
| 100% (deadline missed) | The engineer, Managers and Admins |

If a ticket has no engineer, Managers are warned from the first step.

Reports count a ticket as on time when it was solved before its deadline. That is the moment it became Resolved, or Closed if it was never Resolved. Closing or editing it later does not change this, and reopening it starts again.

## Tech stack

| Part | Built with |
|---|---|
| Frontend | React 18, React Router 7, Vite, Axios, Recharts, Socket.IO client |
| Backend | Node.js, Express, Socket.IO, JWT, bcryptjs, Multer, node-cron |
| Database | MySQL 8 (`mysql2`) |
| Email | Nodemailer for sending, Gmail API for receiving |
| Export | write-excel-file for Excel, PDFKit for PDF |

## Getting started

You need:

- Node.js 22.18 or newer
- MySQL 8
- Git

### 1. Get the code

```bash
git clone https://github.com/adityabhilore/ticket-system.git
cd ticket-system
```

### 2. Install the packages

```bash
cd backend
npm install
cd ../frontend
npm install
```

### 3. Create the database

> **The database structure is not in this repository.** `.sql` files and the `database/` folder are ignored by Git, so you need a copy from someone who already has the system running.

**The person who has the database** exports the empty tables, plus the statuses, priorities and email templates. These files contain no tickets or users.

```bash
mysqldump -u root -p --no-data --result-file=schema.sql TicketingSystem
mysqldump -u root -p --no-create-info --result-file=lookup-data.sql TicketingSystem Status Priority EmailTemplates
```

**You** create a database and load both files:

```bash
mysql -u root -p -e "CREATE DATABASE TicketingSystem CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
mysql -u root -p TicketingSystem -e "source schema.sql"
mysql -u root -p TicketingSystem -e "source lookup-data.sql"
```

The code writes table names with capital letters, such as `Tickets`. On Linux, MySQL treats `Tickets` and `tickets` as different tables, so set `lower_case_table_names=1` when you first install MySQL there. It cannot be changed later. Windows needs no change.

### 4. Add your settings

Copy the example file and fill in your own values:

```bash
cd backend
cp .env.example .env
```

At minimum, set `DB_USER`, `DB_PASSWORD`, `DB_DATABASE` and `JWT_SECRET`. All settings are explained in [Environment variables](#environment-variables).

The frontend needs no settings on your own computer. It uses `http://localhost:5000/api` by default.

### 5. Update an older database

Skip this if you just loaded a fresh copy. Otherwise, run these from `backend/`. Each one is safe to run more than once.

```bash
node migrations/add-password-resets.js
node migrations/add-sla-alerts-and-attachments.js
node migrations/add-articles.js
node migrations/add-resolved-at.js
node migrations/add-reopened-at.js
node migrations/allow-logs-without-ticket.js
```

### 6. Create the first Admin

On a new database, add a company and an Admin in MySQL:

```sql
INSERT INTO Companies (Name, Email, Status)
VALUES ('My Company', 'office@example.com', 'Active');

INSERT INTO Users (Name, Email, PasswordHash, CompanyID, Role)
VALUES ('Admin', 'admin@example.com', 'not-set', LAST_INSERT_ID(), 'Admin');
```

Then choose the password. Run this from `backend/`; it asks for the password without showing it:

```bash
node scripts/reset-password.js admin@example.com
```

After that, log in and create the other users and companies on the Admin pages.

### 7. Start the app

Use two terminals:

```bash
# Terminal 1
cd backend
npm run dev      # restarts when you change the code; use "npm start" to run it normally
```

```bash
# Terminal 2
cd frontend
npm start
```

Open http://localhost:3000. The backend runs on http://localhost:5000, and http://localhost:5000/api/health shows whether it is up.

## Environment variables

Never commit `.env` files. Git already ignores `.env`.

### Backend: `backend/.env`

| Name | Needed | What it is |
|---|---|---|
| `DB_HOST` | No | MySQL server. Default: `localhost` |
| `DB_PORT` | No | MySQL port. Default: `3306` |
| `DB_USER` | Yes | MySQL user |
| `DB_PASSWORD` | Yes | MySQL password |
| `DB_DATABASE` | Yes | Database name |
| `JWT_SECRET` | Yes | Long random text used to sign logins. Keep it secret |
| `JWT_EXPIRE` | No | How long a login lasts. Default: `7d` |
| `PORT` | No | Backend port. Default: `5000` |
| `NODE_ENV` | No | `development` or `production` |
| `FRONTEND_URL` | When live | Address of the frontend, used in email links. Default: `http://localhost:3000` |
| `BACKEND_URL` | When live | Address of the backend, used in the confirm and reopen links. Default: `http://localhost:5000` |
| `SMTP_HOST`, `SMTP_PORT` | For sending email | Mail server and port. Port `465` uses a secure connection from the start |
| `SMTP_USER`, `SMTP_PASS` | For sending email | Mail login. Gmail needs an app password |
| `SMTP_FROM_EMAIL`, `SMTP_FROM_NAME` | For sending email | Sender shown on emails |
| `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REDIRECT_URI`, `GMAIL_REFRESH_TOKEN` | For receiving email | Gmail API access |
| `SUPPORT_EMAIL` | For receiving email | The support address. Emails from it are skipped, to avoid loops |

To make a good `JWT_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### Frontend

| Name | What it is |
|---|---|
| `REACT_APP_API_URL` | Address of the backend API, for example `http://localhost:5000/api` |

This value is built into the frontend. After changing it, restart `npm start` or build again. Production builds read it from `frontend/.env.production`.

## Email setup

The app works without email. In-app notifications still appear, and failed emails are saved in the `EmailNotifications` table.

**Sending email:** fill in the `SMTP_*` values. Without them, password reset links are still printed in the backend terminal, unless `NODE_ENV` is `production`.

**Receiving email** (turning emails into tickets):

1. In Google Cloud, turn on the Gmail API and create OAuth credentials.
2. Put the `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET` and `GMAIL_REDIRECT_URI` values in `backend/.env`.
3. From `backend/`, run `node scripts/getGmailToken.js` and follow the steps it shows.
4. Put the token it gives you in `GMAIL_REFRESH_TOKEN`, then restart the backend.

The inbox is then checked every 30 seconds:

- An email from a registered client becomes a new ticket with Medium priority.
- A reply to an active ticket is added as a comment.
- A reply within 48 hours of a ticket being resolved or closed reopens it. Later replies are ignored.
- Emails from people who are not registered are ignored.

## Running the tests

```bash
cd backend
npm test
node --test tests/reports.test.js
```

`npm test` does not include `reports.test.js`, so run it as shown.

The tests need a local MySQL set up in `backend/.env`, with a user that can create databases. They copy the table structure into a temporary database, use made-up data, and delete the database afterwards. Your own data is not changed and no emails are sent.

> Do not run `node --test` on its own. It also runs the old `test-*.js` scripts in `backend/`, which use your real database.

To check that the frontend builds:

```bash
cd frontend
npm run build
```

The finished files are in `frontend/build`. To check the frontend code for mistakes, run `npm run lint` in `frontend/`.

## Project structure

```
ticket-system/
├── backend/
│   ├── server.js          Starts the API, live updates and scheduled jobs
│   ├── config/            Database and email connections
│   ├── routes/            API addresses
│   ├── controllers/       Request handling for some routes
│   ├── services/          Main logic: tickets, SLA alerts, email, export, live updates
│   ├── middleware/        Login checks, roles, validation, rate limits
│   ├── jobs/              SLA check, every 5 minutes
│   ├── migrations/        Database changes, safe to run again
│   ├── scripts/           Tools such as reset-password.js
│   ├── tests/             Automated tests
│   ├── assets/fonts/      Font for PDF reports, with Hindi and Marathi letters
│   └── uploads/           Ticket and chat files (not in Git)
└── frontend/
    └── src/
        ├── App.jsx        Page addresses and who can open them
        ├── pages/
        │   ├── admin/     Admin pages
        │   ├── manager/   Manager and Engineer pages
        │   ├── client/    Client pages
        │   └── help/      Help articles, for every role
        ├── components/    Shared parts, such as filters, conversation and attachments
        ├── hooks/         Shared logic, such as live data and ticket lists
        ├── services/      Calls to the API
        └── styles/        CSS; theme.css is loaded last and holds the shared look
```

The `check-*.js`, `debug-*.js`, `fix-*.js` and `test-*.js` files directly in `backend/` are old one-off scripts that work on your real database. The app does not use them.

## Database

There are 21 tables:

| Table | What it holds |
|---|---|
| `Companies` | Client companies and the support company |
| `Users` | Everyone who can log in, with their role and company |
| `Tickets` | Tickets, with deadline, engineer, last SLA warning and the time solved (`ResolvedAt`) |
| `TicketComments` | Replies and internal notes (`IsInternal`) |
| `Attachments` | Files on tickets |
| `AuditLogs` | Everything that happened on a ticket |
| `Status` | Open, In Progress, On Hold, Resolved, Closed, Reopened |
| `Priority` | Priorities and their hours (`SLAHours`) |
| `EngineerAssignment` | Who was given a ticket last, for taking turns |
| `Products` | Products the provider supports |
| `CompanyProducts` | Which company uses which product |
| `CSATRatings` | Client ratings, 1 to 5 stars with a comment |
| `Articles` | Help articles, drafts and published |
| `Conversations` | Chats between two people |
| `Messages` | Chat messages |
| `Notifications` | In-app notifications |
| `EmailTemplates` | Text of the emails |
| `EmailNotifications` | Log of sent and failed emails |
| `UserEmailPreferences` | Email choices per user |
| `InboundEmails` | Emails received from Gmail |
| `PasswordResets` | Password reset links, stored as a hash only |

Main links between them:

```
Companies ─┬─< Users
           ├─< Tickets
           └─< CompanyProducts >── Products

Users ────< Tickets                (created by, assigned to)
Tickets ──┬─< TicketComments
          ├─< Attachments
          ├─< AuditLogs
          └─< CSATRatings
Users ────< Conversations ──< Messages
```

Deleted tickets, users, companies and products are hidden with `IsDeleted = 1`, not removed. Check that column in new queries.

## API overview

All addresses start with `/api`. Apart from login, password reset, the health check and the links in emails, every request needs this header:

```
Authorization: Bearer <token>
```

The token comes from `POST /api/auth/login`. JSON answers normally look like `{ "success": true, "data": ... }`, and errors have a `message`.

| Address | What it does | Who |
|---|---|---|
| **Login and account** | | |
| `POST /auth/login` | Log in | Anyone |
| `POST /auth/forgot-password`, `POST /auth/reset-password` | Reset a password; links last 60 minutes | Anyone |
| `GET /auth/me` | The logged-in user | All roles |
| `GET /auth/notifications` | Own notifications, with optional `search`, `type` and `read` | All roles |
| `PUT /auth/notifications/:notificationId/read` | Mark one as read; `PUT /auth/notifications/read` marks all | All roles |
| **Tickets** | | |
| `GET /tickets` | List, with search and filters (below) | All roles, own scope |
| `POST /tickets` | Create a ticket | Logged-in users |
| `GET /tickets/:ticketId` | One ticket with comments and activity | People who can see it |
| `POST /tickets/:ticketId/comment` | Reply, or add a note with `isInternal` | People who can see it |
| `PUT /tickets/:ticketId/status` | Change the status | Engineer (own), Manager |
| `POST /tickets/:ticketId/answer` | Answer whether a Resolved ticket is fixed: `fixed`, and a `reason` if not | Client who created it |
| `PUT /tickets/:ticketId/assign` | Choose the engineer | Admin |
| `GET /tickets/filter-options` | Companies and engineers for the filters | Staff |
| `GET`, `POST /tickets/:ticketId/attachments` | List or add files | People who can see it |
| `GET`, `DELETE /tickets/:ticketId/attachments/:attachmentId` | Download or delete a file | Delete: uploader or Admin |
| **Help articles** | | |
| `GET /articles`, `GET /articles/:articleId` | Search and read | All roles |
| `POST /articles` | Write an article | Staff |
| `PUT`, `DELETE /articles/:articleId` | Change or delete it | Author, Manager, Admin |
| **Chat** | | |
| `GET`, `POST /messages/conversations` | List or start chats | All roles |
| `GET`, `POST /messages/:conversationId` | Read or send messages | People in the chat |
| `POST /messages/upload` | Upload a file for a chat | All roles |
| **Reports and ratings** | | |
| `GET /reports/export?format=xlsx` | Download a report; `format` is `xlsx` or `pdf`, with optional `days` and `timeZone` | Client, Manager, Admin |
| `GET /reports/dashboard`, `GET /reports/sla` | Report figures | Client, Engineer, Manager |
| `GET /admin/reports`, `GET /csat/stats` | Admin report figures, and client ratings; both with optional `days` | Admin; ratings also Manager |
| `POST /csat/submit` | Rate a ticket | Client who created it |
| **Administration** | | |
| `/admin/...` | Users, companies, all tickets, SLA hours, audit logs, reports | Admin |
| `/companies/...` | Companies | Manager and Admin; delete: Admin |
| `/products/...` | Products and which companies have them | Admin |

The rest are in [`backend/routes`](backend/routes).

**Filters for `GET /tickets` and `GET /admin/tickets`**

| Name | Values |
|---|---|
| `search` | Words from the title, a number, or `#12` for exactly ticket 12 |
| `status` | A status name, `active` (not finished) or `finished` (resolved or closed) |
| `priority` | A priority name |
| `company` | Company ID |
| `engineer` | User ID, or `none` for not assigned |
| `overdue` | `1` |
| `days` | Created in the last number of days |
| `sort` | `newest`, `oldest`, `priority` or `sla` (nearest deadline) |
| `page`, `limit` | Page number and size, up to 100 per page |

In an address, write `#12` as `%2312`.

**File limits:** up to 10 MB each. Tickets take up to 5 files at a time: images (JPG, PNG, WebP, GIF), PDF, Word, Excel, CSV, TXT and LOG. Chat takes one file at a time and does not accept CSV.

## Live updates

The browser keeps a Socket.IO connection to the backend, using the same login token. Events only say that something changed. The page then loads the new data from the API, so the access rules stay in one place.

| Event | Meaning |
|---|---|
| `notifications:changed` | The user's notifications changed |
| `messages:new` | A chat has a new message |
| `messages:read` | The user has read a chat |

If the connection drops, pages check for changes every 30 seconds until it is back.

## Going live

Before putting the app online:

- [ ] Set `NODE_ENV=production`, and a new `JWT_SECRET` that you use nowhere else
- [ ] Set `FRONTEND_URL` and `BACKEND_URL` to the real addresses
- [ ] Set `REACT_APP_API_URL` in `frontend/.env.production`, then run `npm run build`
- [ ] Set up the host to open `index.html` for every frontend address, so refreshing a page works
- [ ] Run the migrations on the live database
- [ ] Keep `backend/uploads/` on storage that survives a restart or new release, or uploaded files will be lost
- [ ] Use HTTPS, and a host that allows WebSocket connections
- [ ] Limit which websites can call the API: `cors()` in `backend/server.js` and `cors` in `backend/services/realtime.js` allow all of them now
- [ ] Run only one copy of the backend. The scheduled jobs, live updates and rate limits are not built for several copies
- [ ] Send a test email, and check that its links open the right address
- [ ] Back up the database and the uploads folder regularly

## Troubleshooting

| Problem | What to do |
|---|---|
| `Missing DB_USER or DB_PASSWORD` | Create `backend/.env` and fill in the database values |
| `Access denied for user` | The MySQL user or password in `backend/.env` is wrong |
| `Table ... doesn't exist` or `Unknown column` | Run the [migrations](#5-update-an-older-database). On Linux, also check `lower_case_table_names` |
| `Port 5000 is already in use` | Another copy is running. The backend moves to 5001, but the frontend still calls 5000. Stop the other copy and restart |
| The frontend cannot reach the backend | Check that http://localhost:5000/api/health opens, and check `REACT_APP_API_URL` |
| A new feature does not work after `git pull` | Run `npm install` in both folders, run the migrations, and restart the backend |
| `Email-to-ticket is off` in the terminal | Normal if Gmail is not set up. See [Email setup](#email-setup) |
| Someone forgot their password and email is not set up | From `backend/`, run `node scripts/reset-password.js their@email.com` |

## Contributing

1. Start from the latest `main`: `git checkout main`, then `git pull`
2. Create a branch: `git checkout -b feature/your-feature`
3. Make your change, and add or update tests in `backend/tests/`
4. Run the [tests](#running-the-tests) and check that the frontend builds
5. Commit, push the branch and open a pull request

Database changes need a script in `backend/migrations/` that is safe to run more than once.

## License

This project is proprietary and confidential. The font in `backend/assets/fonts/` (Mukta) has its own license, the SIL Open Font License: see [`OFL.txt`](backend/assets/fonts/OFL.txt).
