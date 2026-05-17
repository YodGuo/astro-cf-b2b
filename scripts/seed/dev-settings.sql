-- Local-dev seed: site settings. Re-runnable via REPLACE on the primary key.
-- Apply with:
--   npx wrangler d1 execute DB --local --file=scripts/seed/dev-settings.sql

REPLACE INTO site_settings (key, value, updated_at) VALUES
  ('siteName',        'Acme Industrial',                                 CURRENT_TIMESTAMP),
  ('tagline',         'Pumps, valves and process equipment for global B2B buyers since 1998.', CURRENT_TIMESTAMP),
  ('contactEmail',    'sales@acme-industrial.example',                   CURRENT_TIMESTAMP),
  ('contactPhone',    '+86 571 8888 8888',                               CURRENT_TIMESTAMP),
  ('logoUrl',         '',                                                CURRENT_TIMESTAMP),
  ('copyrightText',   '',                                                CURRENT_TIMESTAMP),
  ('socialLinks',     '{"linkedin":"https://linkedin.com/company/acme-industrial","youtube":"","twitter":""}', CURRENT_TIMESTAMP);
