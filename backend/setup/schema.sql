-- TicketDesk database: all tables, with the statuses, priorities and email
-- templates the app needs. It holds no users, companies or tickets.
--
-- Load it into an empty database with: node scripts/setup-database.js
--
-- When a migration changes the structure, make the same change here.
-- Keep the capital letters in table names: MySQL on Linux needs them.

CREATE TABLE `Companies` (
  `CompanyID` int NOT NULL AUTO_INCREMENT,
  `Name` varchar(255) NOT NULL,
  `Email` varchar(255) NOT NULL,
  `Status` varchar(50) DEFAULT 'Active',
  `CreatedAt` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedAt` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `IsDeleted` tinyint(1) NOT NULL DEFAULT '0',
  `DeletedAt` datetime DEFAULT NULL,
  `DeletedBy` int DEFAULT NULL,
  PRIMARY KEY (`CompanyID`),
  UNIQUE KEY `Email` (`Email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `Users` (
  `UserID` int NOT NULL AUTO_INCREMENT,
  `Name` varchar(255) NOT NULL,
  `Email` varchar(255) NOT NULL,
  `PasswordHash` text NOT NULL,
  `CompanyID` int NOT NULL,
  `Role` varchar(50) NOT NULL,
  `CreatedAt` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedAt` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `IsDeleted` tinyint(1) NOT NULL DEFAULT '0',
  `DeletedAt` datetime DEFAULT NULL,
  `DeletedBy` int DEFAULT NULL,
  PRIMARY KEY (`UserID`),
  UNIQUE KEY `unique_email_company` (`Email`,`CompanyID`),
  KEY `IX_Users_Email` (`Email`),
  KEY `IX_Users_CompanyID` (`CompanyID`),
  CONSTRAINT `users_ibfk_1` FOREIGN KEY (`CompanyID`) REFERENCES `Companies` (`CompanyID`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `Status` (
  `StatusID` int NOT NULL AUTO_INCREMENT,
  `Name` varchar(50) NOT NULL,
  `Description` varchar(255) DEFAULT NULL,
  `CreatedAt` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`StatusID`),
  UNIQUE KEY `Name` (`Name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `Priority` (
  `PriorityID` int NOT NULL AUTO_INCREMENT,
  `Name` varchar(50) NOT NULL,
  `SLAHours` int NOT NULL,
  `CreatedAt` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`PriorityID`),
  UNIQUE KEY `Name` (`Name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `Products` (
  `ProductID` int NOT NULL AUTO_INCREMENT,
  `ProductName` varchar(255) NOT NULL,
  `ProductVersion` varchar(50) DEFAULT NULL,
  `Category` varchar(100) DEFAULT NULL,
  `TechStack` varchar(255) DEFAULT NULL,
  `Description` text,
  `CreatedAt` datetime DEFAULT CURRENT_TIMESTAMP,
  `UpdatedAt` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `IsDeleted` tinyint(1) DEFAULT '0',
  PRIMARY KEY (`ProductID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `CompanyProducts` (
  `ID` int NOT NULL AUTO_INCREMENT,
  `ProductID` int NOT NULL,
  `ClientCompanyID` int NOT NULL,
  `StartDate` date DEFAULT NULL,
  `Status` enum('Active','Inactive') DEFAULT 'Active',
  `Notes` text,
  `CreatedAt` datetime DEFAULT CURRENT_TIMESTAMP,
  `IsDeleted` tinyint(1) DEFAULT '0',
  `UpdatedAt` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`ID`),
  UNIQUE KEY `unique_assignment` (`ProductID`,`ClientCompanyID`),
  KEY `ClientCompanyID` (`ClientCompanyID`),
  CONSTRAINT `companyproducts_ibfk_1` FOREIGN KEY (`ProductID`) REFERENCES `Products` (`ProductID`) ON DELETE CASCADE,
  CONSTRAINT `companyproducts_ibfk_2` FOREIGN KEY (`ClientCompanyID`) REFERENCES `Companies` (`CompanyID`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `EngineerAssignment` (
  `AssignmentID` int NOT NULL AUTO_INCREMENT,
  `CompanyID` int NOT NULL,
  `LastAssignedEngineerID` int DEFAULT NULL,
  `LastAssignmentAt` datetime DEFAULT NULL,
  `TotalAssignmentsInRotation` int DEFAULT '0',
  `CreatedAt` datetime DEFAULT CURRENT_TIMESTAMP,
  `UpdatedAt` datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`AssignmentID`),
  UNIQUE KEY `CompanyID` (`CompanyID`),
  KEY `LastAssignedEngineerID` (`LastAssignedEngineerID`),
  KEY `idx_company` (`CompanyID`),
  CONSTRAINT `engineerassignment_ibfk_1` FOREIGN KEY (`CompanyID`) REFERENCES `Companies` (`CompanyID`),
  CONSTRAINT `engineerassignment_ibfk_2` FOREIGN KEY (`LastAssignedEngineerID`) REFERENCES `Users` (`UserID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `UserEmailPreferences` (
  `PreferenceID` int NOT NULL AUTO_INCREMENT,
  `UserID` int NOT NULL,
  `EmailOnCreated` tinyint(1) DEFAULT '1',
  `EmailOnAssigned` tinyint(1) DEFAULT '1',
  `EmailOnResolved` tinyint(1) DEFAULT '1',
  `EmailOnCommented` tinyint(1) DEFAULT '1',
  `CreatedAt` datetime DEFAULT CURRENT_TIMESTAMP,
  `UpdatedAt` datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`PreferenceID`),
  UNIQUE KEY `UserID` (`UserID`),
  KEY `idx_userid` (`UserID`),
  KEY `idx_updated` (`UpdatedAt`),
  CONSTRAINT `useremailpreferences_ibfk_1` FOREIGN KEY (`UserID`) REFERENCES `Users` (`UserID`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `PasswordResets` (
  `ResetID` int NOT NULL AUTO_INCREMENT,
  `UserID` int NOT NULL,
  `TokenHash` varchar(64) NOT NULL,
  `ExpiresAt` datetime NOT NULL,
  `Used` tinyint(1) NOT NULL DEFAULT '0',
  `CreatedAt` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`ResetID`),
  KEY `idx_tokenhash` (`TokenHash`),
  KEY `idx_userid` (`UserID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `Tickets` (
  `TicketID` int NOT NULL AUTO_INCREMENT,
  `Title` varchar(255) NOT NULL,
  `Description` longtext NOT NULL,
  `CompanyID` int NOT NULL,
  `CreatedBy` int NOT NULL,
  `AssignedTo` int DEFAULT NULL,
  `PriorityID` int NOT NULL,
  `StatusID` int NOT NULL DEFAULT '1',
  `SLADeadline` datetime NOT NULL,
  `IsOverdue` tinyint(1) DEFAULT '0',
  `CreatedAt` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedAt` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `ResolvedAt` datetime DEFAULT NULL,
  `ReopenedAt` datetime DEFAULT NULL,
  `IsDeleted` tinyint(1) NOT NULL DEFAULT '0',
  `DeletedAt` datetime DEFAULT NULL,
  `DeletedBy` int DEFAULT NULL,
  `ProductID` int DEFAULT NULL,
  `ReopenToken` varchar(64) DEFAULT NULL,
  `ReopenTokenExp` datetime DEFAULT NULL,
  `SourceType` enum('ui','email') DEFAULT 'ui',
  `SourceEmail` varchar(255) DEFAULT NULL,
  `EmailThreadID` varchar(255) DEFAULT NULL,
  `SLAAlertLevel` tinyint NOT NULL DEFAULT '0',
  PRIMARY KEY (`TicketID`),
  KEY `PriorityID` (`PriorityID`),
  KEY `IX_Tickets_CompanyID` (`CompanyID`),
  KEY `IX_Tickets_CreatedBy` (`CreatedBy`),
  KEY `IX_Tickets_AssignedTo` (`AssignedTo`),
  KEY `IX_Tickets_StatusID` (`StatusID`),
  KEY `IX_Tickets_SLADeadline` (`SLADeadline`),
  KEY `IX_Tickets_IsOverdue` (`IsOverdue`),
  KEY `ProductID` (`ProductID`),
  CONSTRAINT `tickets_ibfk_1` FOREIGN KEY (`CompanyID`) REFERENCES `Companies` (`CompanyID`) ON DELETE CASCADE,
  CONSTRAINT `tickets_ibfk_2` FOREIGN KEY (`CreatedBy`) REFERENCES `Users` (`UserID`),
  CONSTRAINT `tickets_ibfk_3` FOREIGN KEY (`AssignedTo`) REFERENCES `Users` (`UserID`),
  CONSTRAINT `tickets_ibfk_4` FOREIGN KEY (`PriorityID`) REFERENCES `Priority` (`PriorityID`),
  CONSTRAINT `tickets_ibfk_5` FOREIGN KEY (`StatusID`) REFERENCES `Status` (`StatusID`),
  CONSTRAINT `tickets_ibfk_6` FOREIGN KEY (`ProductID`) REFERENCES `Products` (`ProductID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `TicketComments` (
  `CommentID` int NOT NULL AUTO_INCREMENT,
  `TicketID` int NOT NULL,
  `UserID` int NOT NULL,
  `CommentText` longtext NOT NULL,
  `IsInternal` tinyint(1) DEFAULT '0',
  `CreatedAt` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedAt` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`CommentID`),
  KEY `UserID` (`UserID`),
  KEY `IX_TicketComments_TicketID` (`TicketID`),
  CONSTRAINT `ticketcomments_ibfk_1` FOREIGN KEY (`TicketID`) REFERENCES `Tickets` (`TicketID`) ON DELETE CASCADE,
  CONSTRAINT `ticketcomments_ibfk_2` FOREIGN KEY (`UserID`) REFERENCES `Users` (`UserID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `Attachments` (
  `AttachmentID` int NOT NULL AUTO_INCREMENT,
  `TicketID` int NOT NULL,
  `FileName` varchar(255) NOT NULL,
  `FilePath` text NOT NULL,
  `CreatedAt` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `UploadedBy` int DEFAULT NULL,
  `MimeType` varchar(127) DEFAULT NULL,
  `FileSize` int DEFAULT NULL,
  PRIMARY KEY (`AttachmentID`),
  KEY `IX_Attachments_TicketID` (`TicketID`),
  KEY `fk_attachments_uploadedby` (`UploadedBy`),
  CONSTRAINT `attachments_ibfk_1` FOREIGN KEY (`TicketID`) REFERENCES `Tickets` (`TicketID`) ON DELETE CASCADE,
  CONSTRAINT `fk_attachments_uploadedby` FOREIGN KEY (`UploadedBy`) REFERENCES `Users` (`UserID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `AuditLogs` (
  `LogID` int NOT NULL AUTO_INCREMENT,
  `TicketID` int DEFAULT NULL,
  `Action` varchar(255) NOT NULL,
  `UserId` int DEFAULT NULL,
  `OldValue` longtext,
  `NewValue` longtext,
  `CreatedAt` datetime DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`LogID`),
  KEY `DoneBy` (`UserId`),
  KEY `IX_AuditLogs_TicketID` (`TicketID`),
  CONSTRAINT `auditlogs_ibfk_1` FOREIGN KEY (`TicketID`) REFERENCES `Tickets` (`TicketID`) ON DELETE CASCADE,
  CONSTRAINT `auditlogs_ibfk_2` FOREIGN KEY (`UserId`) REFERENCES `Users` (`UserID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `CSATRatings` (
  `RatingID` int NOT NULL AUTO_INCREMENT,
  `TicketID` int NOT NULL,
  `UserID` int NOT NULL,
  `Stars` int NOT NULL,
  `Comment` longtext NOT NULL,
  `CreatedAt` datetime DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`RatingID`),
  UNIQUE KEY `TicketID` (`TicketID`),
  KEY `idx_csat_user` (`UserID`),
  KEY `idx_csat_ticket` (`TicketID`),
  CONSTRAINT `csatratings_ibfk_1` FOREIGN KEY (`TicketID`) REFERENCES `Tickets` (`TicketID`) ON DELETE CASCADE,
  CONSTRAINT `csatratings_ibfk_2` FOREIGN KEY (`UserID`) REFERENCES `Users` (`UserID`),
  CONSTRAINT `csatratings_chk_1` CHECK (((`Stars` >= 1) and (`Stars` <= 5)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `Articles` (
  `ArticleID` int NOT NULL AUTO_INCREMENT,
  `Title` varchar(200) NOT NULL,
  `Body` mediumtext NOT NULL,
  `IsPublished` tinyint(1) NOT NULL DEFAULT '0',
  `AuthorID` int NOT NULL,
  `SourceTicketID` int DEFAULT NULL,
  `CreatedAt` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedAt` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`ArticleID`),
  KEY `AuthorID` (`AuthorID`),
  KEY `SourceTicketID` (`SourceTicketID`),
  FULLTEXT KEY `ft_title` (`Title`),
  FULLTEXT KEY `ft_title_body` (`Title`,`Body`),
  CONSTRAINT `articles_ibfk_1` FOREIGN KEY (`AuthorID`) REFERENCES `Users` (`UserID`),
  CONSTRAINT `articles_ibfk_2` FOREIGN KEY (`SourceTicketID`) REFERENCES `Tickets` (`TicketID`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `InboundEmails` (
  `InboundEmailID` int NOT NULL AUTO_INCREMENT,
  `GmailMessageID` varchar(255) NOT NULL,
  `FromEmail` varchar(255) NOT NULL,
  `FromName` varchar(255) DEFAULT NULL,
  `Subject` text,
  `BodyText` longtext,
  `ReceivedAt` datetime NOT NULL,
  `ProcessedAt` datetime DEFAULT NULL,
  `Status` enum('pending','processed','failed','ignored') DEFAULT 'pending',
  `ProcessType` enum('new_ticket','reopen','ignored') DEFAULT NULL,
  `TicketID` int DEFAULT NULL,
  `ErrorMessage` text,
  `CreatedAt` datetime DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`InboundEmailID`),
  UNIQUE KEY `GmailMessageID` (`GmailMessageID`),
  KEY `TicketID` (`TicketID`),
  CONSTRAINT `inboundemails_ibfk_1` FOREIGN KEY (`TicketID`) REFERENCES `Tickets` (`TicketID`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `Notifications` (
  `NotificationID` int NOT NULL AUTO_INCREMENT,
  `UserID` int NOT NULL,
  `TicketID` int NOT NULL,
  `Type` varchar(50) NOT NULL,
  `Title` varchar(255) NOT NULL,
  `Message` longtext NOT NULL,
  `IsRead` tinyint(1) DEFAULT '0',
  `CreatedAt` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `ReadAt` timestamp NULL DEFAULT NULL,
  `InboundEmailID` int DEFAULT NULL,
  PRIMARY KEY (`NotificationID`),
  KEY `IX_Notifications_UserID` (`UserID`),
  KEY `IX_Notifications_TicketID` (`TicketID`),
  KEY `IX_Notifications_IsRead` (`IsRead`),
  KEY `InboundEmailID` (`InboundEmailID`),
  CONSTRAINT `notifications_ibfk_1` FOREIGN KEY (`UserID`) REFERENCES `Users` (`UserID`) ON DELETE CASCADE,
  CONSTRAINT `notifications_ibfk_2` FOREIGN KEY (`TicketID`) REFERENCES `Tickets` (`TicketID`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `Conversations` (
  `ConversationID` int NOT NULL AUTO_INCREMENT,
  `User1ID` int NOT NULL,
  `User2ID` int NOT NULL,
  `LastMessageAt` datetime DEFAULT NULL,
  `CreatedAt` datetime DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`ConversationID`),
  UNIQUE KEY `unique_pair` (`User1ID`,`User2ID`),
  KEY `User2ID` (`User2ID`),
  CONSTRAINT `conversations_ibfk_1` FOREIGN KEY (`User1ID`) REFERENCES `Users` (`UserID`),
  CONSTRAINT `conversations_ibfk_2` FOREIGN KEY (`User2ID`) REFERENCES `Users` (`UserID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `Messages` (
  `MessageID` int NOT NULL AUTO_INCREMENT,
  `ConversationID` int NOT NULL,
  `SenderID` int NOT NULL,
  `MessageText` text NOT NULL,
  `IsRead` tinyint(1) DEFAULT '0',
  `CreatedAt` datetime DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`MessageID`),
  KEY `ConversationID` (`ConversationID`),
  KEY `SenderID` (`SenderID`),
  CONSTRAINT `messages_ibfk_1` FOREIGN KEY (`ConversationID`) REFERENCES `Conversations` (`ConversationID`),
  CONSTRAINT `messages_ibfk_2` FOREIGN KEY (`SenderID`) REFERENCES `Users` (`UserID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `EmailTemplates` (
  `TemplateID` int NOT NULL AUTO_INCREMENT,
  `TemplateName` varchar(100) NOT NULL,
  `TemplateType` varchar(50) NOT NULL,
  `RecipientRole` varchar(50) DEFAULT NULL,
  `Subject` varchar(255) NOT NULL,
  `Body` text NOT NULL,
  `IsActive` tinyint DEFAULT '1',
  `CreatedAt` datetime DEFAULT CURRENT_TIMESTAMP,
  `UpdatedAt` datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`TemplateID`),
  UNIQUE KEY `TemplateName` (`TemplateName`),
  KEY `idx_template_type` (`TemplateType`),
  KEY `idx_active` (`IsActive`),
  KEY `idx_recipient_role` (`RecipientRole`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `EmailNotifications` (
  `NotificationID` int NOT NULL AUTO_INCREMENT,
  `TicketID` int DEFAULT NULL,
  `TemplateType` varchar(50) NOT NULL,
  `RecipientEmail` varchar(255) NOT NULL,
  `RecipientName` varchar(255) DEFAULT NULL,
  `RecipientRole` varchar(50) DEFAULT NULL,
  `Subject` varchar(255) NOT NULL,
  `EmailBody` longtext NOT NULL,
  `Status` enum('PENDING','SENT','FAILED') DEFAULT 'PENDING',
  `ErrorMessage` longtext NOT NULL,
  `AttemptCount` int DEFAULT '1',
  `SentAt` datetime DEFAULT NULL,
  `CreatedAt` datetime DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`NotificationID`),
  KEY `idx_ticket_id` (`TicketID`),
  KEY `idx_status` (`Status`),
  KEY `idx_sent_at` (`SentAt`),
  KEY `idx_email` (`RecipientEmail`),
  KEY `idx_template_type` (`TemplateType`),
  CONSTRAINT `emailnotifications_ibfk_1` FOREIGN KEY (`TicketID`) REFERENCES `Tickets` (`TicketID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The code uses these StatusID and PriorityID numbers, so do not change them.
INSERT INTO `Status` (`StatusID`, `Name`, `Description`) VALUES
  (1, 'Open', 'Ticket is newly created'),
  (2, 'In Progress', 'Ticket is being worked on'),
  (3, 'On Hold', 'Ticket is waiting for client response'),
  (4, 'Resolved', 'Ticket has been resolved'),
  (5, 'Closed', 'Ticket is closed'),
  (6, 'Reopened', 'Ticket was closed but client reported issue not resolved');

-- SLAHours can be changed later on the Admin settings page.
INSERT INTO `Priority` (`PriorityID`, `Name`, `SLAHours`) VALUES
  (1, 'Critical', 3),
  (2, 'High', 8),
  (3, 'Medium', 24),
  (4, 'Low', 48);

INSERT INTO `EmailTemplates` (`TemplateName`, `TemplateType`, `RecipientRole`, `Subject`, `Body`) VALUES
  ('TICKET_CREATED_CLIENT', 'TICKET_CREATED', 'Client', 'Your Ticket #{{TicketID}} Has Been Submitted',
   'Hello {{ClientName}}, your ticket #{{TicketID}} has been created.'),
  ('TICKET_ASSIGNED_ENGINEER', 'TICKET_ASSIGNED', 'Engineer', 'New Ticket #{{TicketID}} Assigned to You',
   'Hello {{EngineerName}}, ticket #{{TicketID}} has been assigned to you.'),
  ('TICKET_CREATED_MANAGER', 'TICKET_CREATED', 'Manager', 'New Ticket #{{TicketID}} - Auto-Assigned to {{AssignedEngineer}}',
   'Hello {{ManagerName}}, new ticket #{{TicketID}} assigned to {{AssignedEngineer}}.'),
  ('TICKET_CREATED_ADMIN', 'TICKET_CREATED', 'Admin', 'System: New Ticket #{{TicketID}} Created & Auto-Assigned',
   'System notification: Ticket #{{TicketID}} created and auto-assigned.'),
  ('TICKET_RESOLVED_CLIENT', 'TICKET_RESOLVED', 'Client', 'Your Ticket #{{TicketID}} Has Been Resolved',
   '<h2>Hello {{ClientName}},</h2>
<p>Your support ticket has been resolved by our engineering team.</p>
<h3>Resolution Details:</h3>
<ul>
  <li><strong>Ticket ID:</strong> #{{TicketID}}</li>
  <li><strong>Title:</strong> {{TicketTitle}}</li>
  <li><strong>Engineer:</strong> {{EngineerName}}</li>
  <li><strong>Resolved At:</strong> {{ResolvedAt}}</li>
</ul>
<h3>Need Help?</h3>
<p>If you have any questions or concerns about the resolution, simply <strong>reply to this email</strong> and our team will assist you.</p>
<p><strong>Note:</strong> You have <strong>48 hours</strong> to reply if you need further assistance. After that, the ticket will be permanently closed.</p>
<p><a href="{{PORTAL_LINK}}" style="color:#2196F3;text-decoration:none;">View Full Ticket Details</a></p>
<p>Thank you for contacting us!<br/>TicketDesk Support Team</p>'),
  ('SLA_ALERT_ENGINEER', 'SLA_ALERT', 'Engineer', '⚠ URGENT: SLA Deadline Approaching for Ticket #{{TicketID}}',
   'Alert {{EngineerName}}, ticket #{{TicketID}} SLA deadline is approaching.'),
  ('TICKET_REOPENED_ENGINEER', 'TICKET_REOPENED', 'Engineer', '[URGENT] Ticket #{{TicketID}} Reopened by Client - Action Required',
   '<h2 style="color:#FF9800;">TICKET REOPENED - ACTION REQUIRED</h2>
<p>Hello {{EngineerName}},</p>
<p>A ticket you previously resolved has been reopened by the client because the issue is not fully resolved.</p>
<h3>Reopened Ticket Details:</h3>
<ul>
  <li><strong>Ticket ID:</strong> #{{TicketID}}</li>
  <li><strong>Title:</strong> {{TicketTitle}}</li>
  <li><strong>Client:</strong> {{ClientName}}</li>
  <li><strong>Status:</strong> <strong style="color:#FF9800;">Reopened</strong></li>
  <li><strong>Reopened At:</strong> {{ReopenedAt}}</li>
</ul>
<h3>What''s Next:</h3>
<p>Please review the ticket and provide a complete resolution. This may require:</p>
<ul>
  <li>Further investigation into the issue</li>
  <li>Additional troubleshooting steps</li>
  <li>Escalation to another team member</li>
</ul>
<p><a href="{{PORTAL_LINK}}" style="background:#FF9800;color:white;padding:10px 20px;text-decoration:none;border-radius:5px;font-weight:bold;">Priority: Update Ticket Now</a></p>
<p><strong>SLA Deadline:</strong> {{SLA_DEADLINE}}</p>
<p>TicketDesk System</p>');
