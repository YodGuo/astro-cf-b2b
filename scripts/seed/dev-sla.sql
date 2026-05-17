-- Local-dev seed: inquiry SLA config + routing rules.
-- Re-runnable via REPLACE on the primary key.
-- Apply with:
--   npx wrangler d1 execute DB --local --file=scripts/seed/dev-sla.sql
--
-- Companion migration: migrations/0009_inquiry_sla.sql
-- Companion spec:      SPEC_M5_inquiry-kanban-sla.md §1.1 & §2.3

REPLACE INTO site_settings (key, value, updated_at) VALUES
  -- SLA thresholds per stage. hours = total deadline, yellow_pct = percentage
  -- of the window at which the badge flips green→yellow (0 = never yellow,
  -- 100 = always yellow until red).
  ('inquiry.sla_config', '{
    "new":        { "hours": 1,  "yellow_pct": 50 },
    "processing": { "hours": 24, "yellow_pct": 50 },
    "quoted":     { "hours": 72, "yellow_pct": 50 }
  }', CURRENT_TIMESTAMP),

  -- Routing rules evaluated top-down. First match wins. An empty `when` {}
  -- matches everything, so put it last as a fallback.
  ('inquiry.routing_rules', '[
    { "name": "default", "when": {}, "assignTo": { "teamRoundRobin": "default-sales" } }
  ]', CURRENT_TIMESTAMP),

  -- Teams referenced by routing_rules.assignTo.teamRoundRobin. Members are
  -- user.id values; an empty array causes the rule to fall through to the
  -- next routing rule (so the system never wedges on an empty team).
  ('inquiry.teams', '{
    "default-sales": [],
    "oem-team":      []
  }', CURRENT_TIMESTAMP),

  -- Notification endpoints. Empty string = channel disabled.
  ('inquiry.notify.slack_webhook', '', CURRENT_TIMESTAMP),
  ('inquiry.notify.breach_email',  '', CURRENT_TIMESTAMP);
