-- Local-dev seed: a few products, news posts, FAQ entries so the public
-- site has something to render. Re-runnable: each row uses ON CONFLICT
-- to update in place rather than duplicate.
--
-- Apply with:
--   npx wrangler d1 execute DB --local --file=scripts/seed/dev-content.sql

-- ---- Products ----------------------------------------------------------------
INSERT INTO cms_products (slug, title, description, image, featured, published_at, tags, body_md, body_html, status)
VALUES
  ('pump-x100',
   'Industrial Pump X100',
   'High-flow centrifugal pump for chemical and water-treatment plants. Stainless 316L wetted parts, 200 m³/h capacity.',
   'https://images.unsplash.com/photo-1581094794329-c8112a89af12?w=800',
   1,
   '2026-04-10',
   '["pumps","industrial","stainless"]',
   '## Features\n\n- 316L stainless steel wetted parts\n- 200 m³/h max flow at 60 m head\n- IE3 efficiency motor (15 kW)\n- ATEX zone 1 option available\n\n## Applications\n\nChemical processing, municipal water treatment, food & beverage CIP loops.',
   '<h2>Features</h2><ul><li>316L stainless steel wetted parts</li><li>200 m³/h max flow at 60 m head</li><li>IE3 efficiency motor (15 kW)</li><li>ATEX zone 1 option available</li></ul><h2>Applications</h2><p>Chemical processing, municipal water treatment, food &amp; beverage CIP loops.</p>',
   'published')
ON CONFLICT(slug) DO UPDATE SET
  title=excluded.title, description=excluded.description, image=excluded.image,
  featured=excluded.featured, published_at=excluded.published_at, tags=excluded.tags,
  body_md=excluded.body_md, body_html=excluded.body_html, status=excluded.status,
  updated_at=CURRENT_TIMESTAMP;

INSERT INTO cms_products (slug, title, description, image, featured, published_at, tags, body_md, body_html, status)
VALUES
  ('valve-vk5',
   'Pneumatic Ball Valve VK5',
   'DN50 pneumatic ball valve with positioner. Fast-acting (0.3 s), full-bore design.',
   'https://images.unsplash.com/photo-1581092335397-9583eb92d232?w=800',
   1,
   '2026-04-08',
   '["valves","pneumatic","industrial"]',
   '## Specifications\n\n- DN50, PN16\n- Body: WCB carbon steel / 316 stainless option\n- Actuator: double-acting, 5–8 bar air supply\n- Cycle time: 0.3 s open / close\n\n## Certifications\n\nCE, ATEX, IECEx, CRN.',
   '<h2>Specifications</h2><ul><li>DN50, PN16</li><li>Body: WCB carbon steel / 316 stainless option</li><li>Actuator: double-acting, 5–8 bar air supply</li><li>Cycle time: 0.3 s open / close</li></ul><h2>Certifications</h2><p>CE, ATEX, IECEx, CRN.</p>',
   'published')
ON CONFLICT(slug) DO UPDATE SET
  title=excluded.title, description=excluded.description, image=excluded.image,
  featured=excluded.featured, published_at=excluded.published_at, tags=excluded.tags,
  body_md=excluded.body_md, body_html=excluded.body_html, status=excluded.status,
  updated_at=CURRENT_TIMESTAMP;

INSERT INTO cms_products (slug, title, description, image, featured, published_at, tags, body_md, body_html, status)
VALUES
  ('mixer-m200',
   'Top-Entry Mixer M200',
   'Variable-speed agitator for tanks 5–50 m³. Mechanical seal, food-grade option.',
   'https://images.unsplash.com/photo-1565793298595-6a879b1d9492?w=800',
   0,
   '2026-03-22',
   '["mixers","industrial"]',
   '## Overview\n\nM200 is a robust top-entry mixer designed for chemical, fermentation and CIP-cleanable food applications.\n\n## Drive options\n\n- 3.0–22 kW IE3 motor\n- VFD-ready\n- ATEX certified',
   '<h2>Overview</h2><p>M200 is a robust top-entry mixer designed for chemical, fermentation and CIP-cleanable food applications.</p><h2>Drive options</h2><ul><li>3.0–22 kW IE3 motor</li><li>VFD-ready</li><li>ATEX certified</li></ul>',
   'published')
ON CONFLICT(slug) DO UPDATE SET
  title=excluded.title, description=excluded.description, image=excluded.image,
  featured=excluded.featured, published_at=excluded.published_at, tags=excluded.tags,
  body_md=excluded.body_md, body_html=excluded.body_html, status=excluded.status,
  updated_at=CURRENT_TIMESTAMP;

-- ---- News --------------------------------------------------------------------
INSERT INTO cms_news (slug, title, excerpt, author, published_at, tags, body_md, body_html, status)
VALUES
  ('iso-2026',
   'CompanyName recertified to ISO 9001:2015',
   'Annual surveillance audit passed with zero non-conformities — our 9th consecutive year.',
   'Quality Team',
   '2026-04-15',
   '["certification","company"]',
   'We are pleased to announce that CompanyName has successfully passed the 2026 ISO 9001:2015 surveillance audit conducted by TÜV NORD.\n\nThe audit covered design, production, sales and after-sales processes across our Wenzhou facility. Auditors highlighted our supplier-qualification programme and statistical-process-control rollout as best-in-class.',
   '<p>We are pleased to announce that CompanyName has successfully passed the 2026 ISO 9001:2015 surveillance audit conducted by TÜV NORD.</p><p>The audit covered design, production, sales and after-sales processes across our Wenzhou facility. Auditors highlighted our supplier-qualification programme and statistical-process-control rollout as best-in-class.</p>',
   'published')
ON CONFLICT(slug) DO UPDATE SET
  title=excluded.title, excerpt=excluded.excerpt, author=excluded.author,
  published_at=excluded.published_at, tags=excluded.tags,
  body_md=excluded.body_md, body_html=excluded.body_html, status=excluded.status,
  updated_at=CURRENT_TIMESTAMP;

INSERT INTO cms_news (slug, title, excerpt, author, published_at, tags, body_md, body_html, status)
VALUES
  ('expo-shanghai-2026',
   'See us at PowerGen Asia 2026 — Shanghai, June 12–15',
   'Booth E3-22. Live demos of the X100 pump and our new ATEX-certified mixer drive.',
   'Marketing',
   '2026-04-02',
   '["events","industrial"]',
   'Join our team at PowerGen Asia 2026, Shanghai New International Expo Center.\n\nWe will be showcasing the **X100 pump** running on a closed-loop test rig, plus the new **ATEX certified mixer drive** with live torque telemetry.',
   '<p>Join our team at PowerGen Asia 2026, Shanghai New International Expo Center.</p><p>We will be showcasing the <strong>X100 pump</strong> running on a closed-loop test rig, plus the new <strong>ATEX certified mixer drive</strong> with live torque telemetry.</p>',
   'published')
ON CONFLICT(slug) DO UPDATE SET
  title=excluded.title, excerpt=excluded.excerpt, author=excluded.author,
  published_at=excluded.published_at, tags=excluded.tags,
  body_md=excluded.body_md, body_html=excluded.body_html, status=excluded.status,
  updated_at=CURRENT_TIMESTAMP;

-- ---- FAQ ---------------------------------------------------------------------
INSERT INTO cms_faq (slug, question, category, display_order, body_md, body_html, status)
VALUES
  ('moq', 'What is your minimum order quantity (MOQ)?', 'ordering', 1,
   'MOQ varies by product. Standard catalogue items typically start at 1 unit; OEM/custom orders usually have a 10-piece floor. Contact sales for specifics.',
   '<p>MOQ varies by product. Standard catalogue items typically start at 1 unit; OEM/custom orders usually have a 10-piece floor. Contact sales for specifics.</p>',
   'published')
ON CONFLICT(slug) DO UPDATE SET
  question=excluded.question, category=excluded.category, display_order=excluded.display_order,
  body_md=excluded.body_md, body_html=excluded.body_html, status=excluded.status,
  updated_at=CURRENT_TIMESTAMP;

INSERT INTO cms_faq (slug, question, category, display_order, body_md, body_html, status)
VALUES
  ('lead-time', 'What is the typical lead time?', 'ordering', 2,
   '15–25 days for stocked items, 35–60 days for OEM/custom builds. Air freight available on request.',
   '<p>15–25 days for stocked items, 35–60 days for OEM/custom builds. Air freight available on request.</p>',
   'published')
ON CONFLICT(slug) DO UPDATE SET
  question=excluded.question, category=excluded.category, display_order=excluded.display_order,
  body_md=excluded.body_md, body_html=excluded.body_html, status=excluded.status,
  updated_at=CURRENT_TIMESTAMP;

INSERT INTO cms_faq (slug, question, category, display_order, body_md, body_html, status)
VALUES
  ('shipping-incoterms', 'Which Incoterms do you support?', 'shipping', 1,
   'FOB (Ningbo / Shanghai), CIF, DAP and DDP for major destinations in EU, NA, SEA and ME.',
   '<p>FOB (Ningbo / Shanghai), CIF, DAP and DDP for major destinations in EU, NA, SEA and ME.</p>',
   'published')
ON CONFLICT(slug) DO UPDATE SET
  question=excluded.question, category=excluded.category, display_order=excluded.display_order,
  body_md=excluded.body_md, body_html=excluded.body_html, status=excluded.status,
  updated_at=CURRENT_TIMESTAMP;

INSERT INTO cms_faq (slug, question, category, display_order, body_md, body_html, status)
VALUES
  ('warranty', 'What warranty do you offer?', 'after-sales', 1,
   'Standard 12 months from B/L date. Extended 24 / 36-month options for selected product lines — ask sales.',
   '<p>Standard 12 months from B/L date. Extended 24 / 36-month options for selected product lines — ask sales.</p>',
   'published')
ON CONFLICT(slug) DO UPDATE SET
  question=excluded.question, category=excluded.category, display_order=excluded.display_order,
  body_md=excluded.body_md, body_html=excluded.body_html, status=excluded.status,
  updated_at=CURRENT_TIMESTAMP;
