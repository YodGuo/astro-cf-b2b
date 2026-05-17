-- 0009_inquiry_sla.sql
-- M5: Inquiry SLA + assignment.
--
-- Adds tracking columns for SLA calculation and ownership, plus an audit
-- trail table for assignment history. All new columns are nullable so the
-- migration is safe to apply to a table with existing rows.
--
-- Companion code lives in src/lib/inquiry-sla.ts (Phase B of M5).
-- See SPEC_M5_inquiry-kanban-sla.md §2.1 for the design notes.

-- ---------------------------------------------------------------------------
-- inquiries: new tracking columns
-- ---------------------------------------------------------------------------

ALTER TABLE inquiries ADD COLUMN assigned_to TEXT DEFAULT NULL;
ALTER TABLE inquiries ADD COLUMN assigned_at DATETIME DEFAULT NULL;
ALTER TABLE inquiries ADD COLUMN responded_at DATETIME DEFAULT NULL;
ALTER TABLE inquiries ADD COLUMN last_activity_at DATETIME DEFAULT NULL;

-- Cached SLA fields. Updated by the 5-minute cron + on state transitions so
-- list queries can sort/filter on sla_status without recomputing each row.
-- See SPEC §2.1 for the trade-off vs. computing on read.
ALTER TABLE inquiries ADD COLUMN sla_status TEXT DEFAULT NULL;
ALTER TABLE inquiries ADD COLUMN sla_due_at DATETIME DEFAULT NULL;

-- Backfill last_activity_at for existing rows so the first cron run doesn't
-- flip every legacy inquiry to "red" against a NULL anchor.
UPDATE inquiries SET last_activity_at = created_at WHERE last_activity_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_inquiries_assigned ON inquiries(assigned_to, status);
CREATE INDEX IF NOT EXISTS idx_inquiries_sla      ON inquiries(sla_status, sla_due_at);
CREATE INDEX IF NOT EXISTS idx_inquiries_active   ON inquiries(status, last_activity_at);

-- ---------------------------------------------------------------------------
-- inquiry_assignments: per-inquiry assignment history
-- ---------------------------------------------------------------------------
-- Separate from admin_audit_log so a single inquiry's assignment history can
-- be looked up without scanning the full audit chain. The full audit log
-- still records the event for global tracking; this table is the per-resource
-- view.

CREATE TABLE IF NOT EXISTS inquiry_assignments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  inquiry_id INTEGER NOT NULL REFERENCES inquiries(id) ON DELETE CASCADE,
  assigned_to TEXT NOT NULL,
  assigned_by TEXT,                              -- NULL when auto-assigned
  reason TEXT,                                   -- rule name, or 'manual'
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_inquiry_assignments_inquiry
  ON inquiry_assignments(inquiry_id, created_at);
