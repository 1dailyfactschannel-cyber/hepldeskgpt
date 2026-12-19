CREATE TABLE calendars (id INTEGER PRIMARY KEY AUTOINCREMENT, workspace TEXT NOT NULL, name TEXT NOT NULL, offset_minutes INTEGER NOT NULL DEFAULT 180, start_hour INTEGER NOT NULL DEFAULT 9, end_hour INTEGER NOT NULL DEFAULT 18, weekdays TEXT NOT NULL DEFAULT '1,2,3,4,5', holidays TEXT NOT NULL DEFAULT '', UNIQUE(workspace,name));
--> statement-breakpoint
ALTER TABLE policies ADD COLUMN calendar_id INTEGER REFERENCES calendars(id);
--> statement-breakpoint
ALTER TABLE tickets ADD COLUMN major INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE tickets ADD COLUMN paused_work_ms INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE tickets ADD COLUMN assigned_at TEXT;
