CREATE TABLE workspaces (id TEXT PRIMARY KEY, seeded INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE TABLE tickets (
 id INTEGER PRIMARY KEY AUTOINCREMENT, workspace TEXT NOT NULL REFERENCES workspaces(id),
 subject TEXT NOT NULL, description TEXT NOT NULL, type TEXT NOT NULL, priority TEXT NOT NULL, status TEXT NOT NULL,
 org TEXT NOT NULL, requester TEXT NOT NULL, assignee TEXT NOT NULL DEFAULT '', team TEXT NOT NULL DEFAULT '',
 category TEXT NOT NULL DEFAULT '', created TEXT NOT NULL, updated TEXT NOT NULL, first_response TEXT, resolved TEXT,
 pause_started TEXT, paused_ms INTEGER NOT NULL DEFAULT 0, parent_id INTEGER REFERENCES tickets(id), version INTEGER NOT NULL DEFAULT 1
);
--> statement-breakpoint
CREATE INDEX tickets_workspace_status ON tickets(workspace,status,updated);
--> statement-breakpoint
CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, workspace TEXT NOT NULL, ticket_id INTEGER NOT NULL REFERENCES tickets(id), author TEXT NOT NULL, body TEXT NOT NULL, internal INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX messages_ticket ON messages(workspace,ticket_id,id);
--> statement-breakpoint
CREATE TABLE audit (id INTEGER PRIMARY KEY AUTOINCREMENT, workspace TEXT NOT NULL, ticket_id INTEGER, actor TEXT NOT NULL, action TEXT NOT NULL, details TEXT NOT NULL, created TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX audit_workspace ON audit(workspace,ticket_id,id);
--> statement-breakpoint
CREATE TABLE approvals (id INTEGER PRIMARY KEY AUTOINCREMENT, workspace TEXT NOT NULL, ticket_id INTEGER NOT NULL REFERENCES tickets(id), round INTEGER NOT NULL, approver TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Ожидает', comment TEXT NOT NULL DEFAULT '', created TEXT NOT NULL, decided TEXT, UNIQUE(workspace,ticket_id,round));
--> statement-breakpoint
CREATE TABLE organizations (id INTEGER PRIMARY KEY AUTOINCREMENT, workspace TEXT NOT NULL, name TEXT NOT NULL, contact TEXT NOT NULL DEFAULT '', UNIQUE(workspace,name));
--> statement-breakpoint
CREATE TABLE teams (id INTEGER PRIMARY KEY AUTOINCREMENT, workspace TEXT NOT NULL, name TEXT NOT NULL, lead TEXT NOT NULL DEFAULT '', UNIQUE(workspace,name));
--> statement-breakpoint
CREATE TABLE knowledge (id INTEGER PRIMARY KEY AUTOINCREMENT, workspace TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, category TEXT NOT NULL, published INTEGER NOT NULL DEFAULT 0, updated TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE catalog (id INTEGER PRIMARY KEY AUTOINCREMENT, workspace TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL, team TEXT NOT NULL, priority TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
--> statement-breakpoint
CREATE TABLE rules (id INTEGER PRIMARY KEY AUTOINCREMENT, workspace TEXT NOT NULL, title TEXT NOT NULL, priority TEXT NOT NULL, team TEXT NOT NULL, assignee TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
--> statement-breakpoint
CREATE TABLE policies (workspace TEXT NOT NULL, priority TEXT NOT NULL, response_minutes INTEGER NOT NULL, resolution_minutes INTEGER NOT NULL, ola_minutes INTEGER NOT NULL, PRIMARY KEY(workspace,priority));
--> statement-breakpoint
CREATE TABLE events (id INTEGER PRIMARY KEY AUTOINCREMENT, workspace TEXT NOT NULL, title TEXT NOT NULL, source TEXT NOT NULL, severity TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'Новый', ticket_id INTEGER REFERENCES tickets(id), created TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, workspace TEXT NOT NULL, ticket_id INTEGER NOT NULL REFERENCES tickets(id), recipient TEXT NOT NULL, text TEXT NOT NULL, created TEXT NOT NULL, read INTEGER NOT NULL DEFAULT 0);
