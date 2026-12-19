CREATE TABLE members (
 id INTEGER PRIMARY KEY AUTOINCREMENT, workspace TEXT NOT NULL REFERENCES workspaces(id),
 email TEXT NOT NULL, name TEXT NOT NULL, profile TEXT NOT NULL CHECK(profile IN ('admin','manager','agent','approver','client_admin','client')),
 organization_id INTEGER REFERENCES organizations(id), active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
 password_hash TEXT, demo INTEGER NOT NULL DEFAULT 0 CHECK(demo IN (0,1)), created TEXT NOT NULL, updated TEXT NOT NULL,
 UNIQUE(workspace,email)
);
--> statement-breakpoint
CREATE INDEX members_workspace_active ON members(workspace,active,profile);
--> statement-breakpoint
CREATE TABLE member_teams (workspace TEXT NOT NULL REFERENCES workspaces(id), member_id INTEGER NOT NULL REFERENCES members(id), team_id INTEGER NOT NULL REFERENCES teams(id), PRIMARY KEY(workspace,member_id,team_id));
--> statement-breakpoint
CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, workspace TEXT NOT NULL REFERENCES workspaces(id), member_id INTEGER NOT NULL REFERENCES members(id), created TEXT NOT NULL, expires TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX sessions_member ON sessions(workspace,member_id);
--> statement-breakpoint
CREATE TABLE invitations (token_hash TEXT PRIMARY KEY, workspace TEXT NOT NULL REFERENCES workspaces(id), member_id INTEGER NOT NULL REFERENCES members(id), created TEXT NOT NULL, expires TEXT NOT NULL, consumed TEXT);
--> statement-breakpoint
CREATE INDEX invitations_member ON invitations(workspace,member_id);
--> statement-breakpoint
CREATE TABLE login_attempts (workspace TEXT NOT NULL REFERENCES workspaces(id), email TEXT NOT NULL, window_start INTEGER NOT NULL, failures INTEGER NOT NULL, PRIMARY KEY(workspace,email));
--> statement-breakpoint
CREATE TABLE access_audit (id INTEGER PRIMARY KEY AUTOINCREMENT, workspace TEXT NOT NULL REFERENCES workspaces(id), actor_id INTEGER REFERENCES members(id), action TEXT NOT NULL, target_id INTEGER, details TEXT NOT NULL DEFAULT '', created TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX access_audit_workspace ON access_audit(workspace,id);
--> statement-breakpoint
ALTER TABLE tickets ADD COLUMN requester_id INTEGER REFERENCES members(id);
--> statement-breakpoint
ALTER TABLE tickets ADD COLUMN assignee_id INTEGER REFERENCES members(id);
--> statement-breakpoint
ALTER TABLE tickets ADD COLUMN organization_id INTEGER REFERENCES organizations(id);
--> statement-breakpoint
ALTER TABLE tickets ADD COLUMN team_id INTEGER REFERENCES teams(id);
--> statement-breakpoint
ALTER TABLE tickets ADD COLUMN mutation_id TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX tickets_mutation ON tickets(workspace,mutation_id);
--> statement-breakpoint
CREATE INDEX tickets_requester ON tickets(workspace,requester_id);
--> statement-breakpoint
CREATE INDEX tickets_team ON tickets(workspace,team_id);
--> statement-breakpoint
ALTER TABLE approvals ADD COLUMN approver_id INTEGER REFERENCES members(id);
--> statement-breakpoint
ALTER TABLE approvals ADD COLUMN requested_by INTEGER REFERENCES members(id);
--> statement-breakpoint
CREATE TABLE notification_reads (workspace TEXT NOT NULL REFERENCES workspaces(id), notification_id INTEGER NOT NULL REFERENCES notifications(id), member_id INTEGER NOT NULL REFERENCES members(id), read_at TEXT NOT NULL, PRIMARY KEY(workspace,notification_id,member_id));
