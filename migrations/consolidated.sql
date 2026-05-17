-- =============================================================================
-- consolidated.sql — 完整数据库 schema（合并 0001~0007）
--
-- 包含：Better Auth 表、CMS 内容表、业务表、SEO 表、翻译种子数据、
--       询盘备注、产品规格、AI 分类、转化漏斗、版本历史、Webhook
--
-- 部署方式（二选一）：
--   新数据库： wrangler d1 execute DB --file=./migrations/consolidated.sql
--   增量更新： wrangler d1 execute DB --file=./migrations/consolidated.sql
--             （所有语句均使用 IF NOT EXISTS / ADD COLUMN IF NOT EXISTS，
--               可安全重复执行）
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Better Auth tables
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS user (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  emailVerified INTEGER NOT NULL DEFAULT 0,
  image TEXT,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  role TEXT NOT NULL DEFAULT 'customer'
);

CREATE TABLE IF NOT EXISTS session (
  id TEXT PRIMARY KEY,
  expiresAt DATETIME NOT NULL,
  token TEXT NOT NULL UNIQUE,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ipAddress TEXT,
  userAgent TEXT,
  userId TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_session_userId ON session(userId);

CREATE TABLE IF NOT EXISTS account (
  id TEXT PRIMARY KEY,
  accountId TEXT NOT NULL,
  providerId TEXT NOT NULL,
  userId TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  accessToken TEXT,
  refreshToken TEXT,
  idToken TEXT,
  accessTokenExpiresAt DATETIME,
  refreshTokenExpiresAt DATETIME,
  scope TEXT,
  password TEXT,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_account_userId ON account(userId);

CREATE TABLE IF NOT EXISTS verification (
  id TEXT PRIMARY KEY,
  identifier TEXT NOT NULL,
  value TEXT NOT NULL,
  expiresAt DATETIME NOT NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_verification_identifier ON verification(identifier);

-- -----------------------------------------------------------------------------
-- 2. CMS content tables
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS cms_products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT,
  image TEXT,
  featured INTEGER NOT NULL DEFAULT 0,
  published_at DATETIME,
  tags TEXT NOT NULL DEFAULT '[]',
  body_md TEXT NOT NULL DEFAULT '',
  body_html TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_cms_products_status   ON cms_products(status, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_cms_products_featured ON cms_products(featured, published_at DESC);

CREATE TABLE IF NOT EXISTS cms_news (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  excerpt TEXT,
  author TEXT NOT NULL DEFAULT 'Admin',
  published_at DATETIME NOT NULL,
  tags TEXT NOT NULL DEFAULT '[]',
  body_md TEXT NOT NULL DEFAULT '',
  body_html TEXT NOT NULL DEFAULT '',
  image TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  quality_score INTEGER,
  source TEXT NOT NULL DEFAULT 'manual',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_cms_news_status ON cms_news(status, published_at DESC);

CREATE TABLE IF NOT EXISTS cms_faq (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  question TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  display_order INTEGER NOT NULL DEFAULT 0,
  body_md TEXT NOT NULL DEFAULT '',
  body_html TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_cms_faq_status ON cms_faq(status, category, display_order);

-- -----------------------------------------------------------------------------
-- 3. Business tables
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS inquiries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_email TEXT,
  customer_name TEXT,
  message TEXT,
  status TEXT NOT NULL DEFAULT 'new',
  landing_page TEXT,
  utm_source TEXT,
  utm_medium TEXT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  user_id TEXT
);
CREATE INDEX IF NOT EXISTS idx_inquiries_email  ON inquiries(customer_email);
CREATE INDEX IF NOT EXISTS idx_inquiries_user   ON inquiries(user_id);
CREATE INDEX IF NOT EXISTS idx_inquiries_status ON inquiries(status, created_at);

CREATE TABLE IF NOT EXISTS inquiry_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  inquiry_id INTEGER NOT NULL REFERENCES inquiries(id) ON DELETE CASCADE,
  product_slug TEXT NOT NULL,
  product_name TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_inquiry_items_inquiry ON inquiry_items(inquiry_id);
CREATE INDEX IF NOT EXISTS idx_inquiry_items_slug    ON inquiry_items(product_slug);

CREATE TABLE IF NOT EXISTS inquiry_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  inquiry_id INTEGER NOT NULL REFERENCES inquiries(id) ON DELETE CASCADE,
  admin_email TEXT NOT NULL,
  content TEXT NOT NULL,
  visibility TEXT NOT NULL DEFAULT 'internal',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_inquiry_notes_inquiry ON inquiry_notes(inquiry_id, created_at);

CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_slug TEXT,
  author_email TEXT,
  content TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_comments_slug_status ON comments(post_slug, status);

CREATE TABLE IF NOT EXISTS site_settings (
  key TEXT PRIMARY KEY,
  value TEXT,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS admin_audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_email TEXT,
  action TEXT,
  target_type TEXT,
  detail TEXT,
  ip TEXT,
  chain_hash TEXT,
  prev_hash TEXT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_audit_admin   ON admin_audit_log(admin_email);
CREATE INDEX IF NOT EXISTS idx_audit_action  ON admin_audit_log(action);
CREATE INDEX IF NOT EXISTS idx_audit_created ON admin_audit_log(created_at);

CREATE TABLE IF NOT EXISTS notification_configs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  platform TEXT NOT NULL,
  name TEXT,
  webhook_url TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  events TEXT NOT NULL DEFAULT '[]',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS session_revocations (
  token_fingerprint TEXT PRIMARY KEY,
  revoked_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS email_daily_count (
  date TEXT PRIMARY KEY,
  sent_count INTEGER NOT NULL DEFAULT 0
);

CREATE VIEW IF NOT EXISTS email_monthly_count AS
  SELECT substr(date, 1, 7) AS month, SUM(sent_count) AS total
  FROM email_daily_count GROUP BY 1;

-- -----------------------------------------------------------------------------
-- 4. SEO & analytics tables
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS seo_keywords (
  keyword TEXT NOT NULL,
  url TEXT NOT NULL,
  clicks INTEGER DEFAULT 0,
  impressions INTEGER DEFAULT 0,
  ctr REAL DEFAULT 0,
  position REAL DEFAULT 100,
  position_change_7d REAL DEFAULT 0,
  last_updated DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (keyword, url)
);
CREATE INDEX IF NOT EXISTS idx_seo_kw_url ON seo_keywords(url);
CREATE INDEX IF NOT EXISTS idx_seo_kw_position ON seo_keywords(position);

CREATE TABLE IF NOT EXISTS seo_page_performance (
  page_url TEXT PRIMARY KEY,
  clicks INTEGER DEFAULT 0,
  impressions INTEGER DEFAULT 0,
  avg_position REAL DEFAULT 100,
  ctr REAL DEFAULT 0,
  last_updated DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- -----------------------------------------------------------------------------
-- 5. API configs table
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS api_configs (
  provider TEXT PRIMARY KEY,
  key TEXT NOT NULL,
  secret TEXT,
  extra TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- -----------------------------------------------------------------------------
-- 6. Translations table + seed data
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS translations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL,
  locale TEXT NOT NULL DEFAULT 'en',
  value TEXT NOT NULL DEFAULT '',
  group_name TEXT NOT NULL DEFAULT 'general',
  description TEXT,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_by TEXT,
  UNIQUE(key, locale)
);

CREATE INDEX IF NOT EXISTS idx_translations_locale ON translations(locale);
CREATE INDEX IF NOT EXISTS idx_translations_group ON translations(group_name);
CREATE INDEX IF NOT EXISTS idx_translations_key_locale ON translations(key, locale);

INSERT OR IGNORE INTO translations (key, locale, value, group_name, description) VALUES
('nav.home', 'en', 'Home', 'nav', 'Navigation link'),
('nav.products', 'en', 'Products', 'nav', 'Navigation link'),
('nav.news', 'en', 'News', 'nav', 'Navigation link'),
('nav.faq', 'en', 'FAQ', 'nav', 'Navigation link'),
('nav.about', 'en', 'About', 'nav', 'Navigation link'),
('nav.inquiry', 'en', 'Inquire', 'nav', 'Navigation CTA button'),
('nav.login', 'en', 'Login', 'nav', 'Auth link'),
('nav.search', 'en', 'Search', 'nav', 'Search link'),

('home.heroTitle', 'en', 'Industrial-Grade Manufacturing Solutions', 'home', 'Homepage hero heading'),
('home.heroSubtext', 'en', 'Delivering precision-engineered products to 40+ countries. ISO 9001 certified, 100 000 m² facility, 200+ engineers.', 'home', 'Homepage hero description'),
('home.browseProducts', 'en', 'Browse Products', 'home', 'Homepage CTA button'),
('home.sendInquiry', 'en', 'Send Inquiry', 'home', 'Homepage CTA button'),
('home.featuredProducts', 'en', 'Featured Products', 'home', 'Section heading'),
('home.viewAll', 'en', 'View all', 'home', 'Link text'),
('home.latestNews', 'en', 'Latest News', 'home', 'Section heading'),
('home.allNews', 'en', 'All news', 'home', 'Link text'),
('home.commonQuestions', 'en', 'Common Questions', 'home', 'Section heading'),
('home.allFaq', 'en', 'All FAQ', 'home', 'Link text'),
('home.readyToStart', 'en', 'Ready to get started?', 'home', 'CTA section heading'),
('home.readySubtext', 'en', 'Tell us your requirements and our engineering team will respond within 8 business hours with a tailored proposal.', 'home', 'CTA section description'),
('home.sendInquiryCta', 'en', 'Send Inquiry', 'home', 'CTA button'),

('footer.products', 'en', 'Products', 'footer', 'Footer heading'),
('footer.services', 'en', 'Services', 'footer', 'Footer heading'),
('footer.contact', 'en', 'Contact', 'footer', 'Footer heading'),
('footer.allProducts', 'en', 'All Products', 'footer', 'Footer link'),
('footer.faq', 'en', 'FAQ', 'footer', 'Footer link'),
('footer.aboutUs', 'en', 'About Us', 'footer', 'Footer link'),
('footer.news', 'en', 'News', 'footer', 'Footer link'),
('footer.sendInquiry', 'en', 'Send Inquiry', 'footer', 'Footer link'),
('footer.copyright', 'en', 'All rights reserved.', 'footer', 'Copyright suffix');

INSERT OR IGNORE INTO translations (key, locale, value, group_name, description) VALUES
('nav.home', 'zh', '首页', 'nav', '导航链接'),
('nav.products', 'zh', '产品', 'nav', '导航链接'),
('nav.news', 'zh', '新闻', 'nav', '导航链接'),
('nav.faq', 'zh', '常见问题', 'nav', '导航链接'),
('nav.about', 'zh', '关于我们', 'nav', '导航链接'),
('nav.inquiry', 'zh', '询盘', 'nav', '导航CTA按钮'),
('nav.login', 'zh', '登录', 'nav', '认证链接'),
('nav.search', 'zh', '搜索', 'nav', '搜索链接'),

('home.heroTitle', 'zh', '工业级制造解决方案', 'home', '首页主标题'),
('home.heroSubtext', 'zh', '为40多个国家提供精密工程产品。ISO 9001认证，10万平方米厂房，200多名工程师。', 'home', '首页主描述'),
('home.browseProducts', 'zh', '浏览产品', 'home', '首页CTA按钮'),
('home.sendInquiry', 'zh', '发送询盘', 'home', '首页CTA按钮'),
('home.featuredProducts', 'zh', '精选产品', 'home', '区块标题'),
('home.viewAll', 'zh', '查看全部', 'home', '链接文字'),
('home.latestNews', 'zh', '最新新闻', 'home', '区块标题'),
('home.allNews', 'zh', '全部新闻', 'home', '链接文字'),
('home.commonQuestions', 'zh', '常见问题', 'home', '区块标题'),
('home.allFaq', 'zh', '全部常见问题', 'home', '链接文字'),
('home.readyToStart', 'zh', '准备开始了吗？', 'home', 'CTA区块标题'),
('home.readySubtext', 'zh', '告诉我们您的需求，我们的工程团队将在8个工作小时内回复并提供定制方案。', 'home', 'CTA区块描述'),
('home.sendInquiryCta', 'zh', '发送询盘', 'home', 'CTA按钮'),

('footer.products', 'zh', '产品', 'footer', '页脚标题'),
('footer.services', 'zh', '服务', 'footer', '页脚标题'),
('footer.contact', 'zh', '联系我们', 'footer', '页脚标题'),
('footer.allProducts', 'zh', '全部产品', 'footer', '页脚链接'),
('footer.faq', 'zh', '常见问题', 'footer', '页脚链接'),
('footer.aboutUs', 'zh', '关于我们', 'footer', '页脚链接'),
('footer.news', 'zh', '新闻', 'footer', '页脚链接'),
('footer.sendInquiry', 'zh', '发送询盘', 'footer', '页脚链接'),
('footer.copyright', 'zh', '版权所有。', 'footer', '版权后缀');

-- -----------------------------------------------------------------------------
-- 7. Post-creation ALTER TABLE (safe to re-run)
-- -----------------------------------------------------------------------------

ALTER TABLE cms_products ADD COLUMN specs TEXT DEFAULT '[]';
ALTER TABLE inquiries ADD COLUMN ai_category TEXT DEFAULT NULL;
ALTER TABLE inquiries ADD COLUMN ai_priority TEXT DEFAULT NULL;
ALTER TABLE inquiries ADD COLUMN referrer_slug TEXT DEFAULT NULL;
ALTER TABLE inquiries ADD COLUMN referrer_url TEXT DEFAULT NULL;
ALTER TABLE admin_audit_log ADD COLUMN chain_hash TEXT DEFAULT NULL;
ALTER TABLE admin_audit_log ADD COLUMN prev_hash TEXT DEFAULT NULL;

-- -----------------------------------------------------------------------------
-- 8. CMS revision history
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS cms_revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  collection TEXT NOT NULL,
  item_slug TEXT NOT NULL,
  body_md TEXT NOT NULL,
  frontmatter TEXT NOT NULL,
  saved_by TEXT NOT NULL,
  saved_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_revisions_item ON cms_revisions(collection, item_slug, saved_at);

-- -----------------------------------------------------------------------------
-- 9. Webhook outbound configs
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS webhook_configs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  secret TEXT,
  events TEXT NOT NULL DEFAULT '["inquiry.created","inquiry.updated"]',
  headers TEXT DEFAULT '{}',
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- -----------------------------------------------------------------------------
-- 10. User basket for cross-device sync
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS user_basket (
  user_id TEXT PRIMARY KEY,
  items_json TEXT NOT NULL DEFAULT '[]',
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- -----------------------------------------------------------------------------
-- 11. Inquiry attachments (R2-backed file uploads)
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS inquiry_attachments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  inquiry_id INTEGER NOT NULL REFERENCES inquiries(id) ON DELETE CASCADE,
  r2_key TEXT NOT NULL,
  filename TEXT NOT NULL,
  size INTEGER NOT NULL,
  mime TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_attachments_inquiry ON inquiry_attachments(inquiry_id);

-- -----------------------------------------------------------------------------
-- 12. CMS certifications & case studies (homepage trust elements)
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS cms_certifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  image TEXT,
  description TEXT,
  display_order INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_cms_cert_status ON cms_certifications(status, display_order);

CREATE TABLE IF NOT EXISTS cms_cases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  excerpt TEXT,
  image TEXT,
  industry TEXT,
  tags TEXT NOT NULL DEFAULT '[]',
  body_md TEXT NOT NULL DEFAULT '',
  body_html TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_cms_cases_status ON cms_cases(status, created_at DESC);

-- -----------------------------------------------------------------------------
-- 13. Product gallery images & documents
-- -----------------------------------------------------------------------------

ALTER TABLE cms_products ADD COLUMN gallery_images TEXT DEFAULT '[]';
ALTER TABLE cms_products ADD COLUMN documents TEXT DEFAULT '[]';

-- -----------------------------------------------------------------------------
-- 14. Inquiry structured procurement fields (M1 expansion)
-- -----------------------------------------------------------------------------

ALTER TABLE inquiries ADD COLUMN moq TEXT DEFAULT NULL;
ALTER TABLE inquiries ADD COLUMN target_price TEXT DEFAULT NULL;
ALTER TABLE inquiries ADD COLUMN delivery_deadline TEXT DEFAULT NULL;
ALTER TABLE inquiries ADD COLUMN destination_port TEXT DEFAULT NULL;
ALTER TABLE inquiries ADD COLUMN application_industry TEXT DEFAULT NULL;
ALTER TABLE inquiries ADD COLUMN oem_required INTEGER NOT NULL DEFAULT 0;
ALTER TABLE inquiries ADD COLUMN fob_required INTEGER NOT NULL DEFAULT 0;
ALTER TABLE inquiries ADD COLUMN cif_required INTEGER NOT NULL DEFAULT 0;
ALTER TABLE inquiries ADD COLUMN payment_terms TEXT DEFAULT NULL;

-- -----------------------------------------------------------------------------
-- 15. Inquiry messages & quote attachments (F2: customer dialogue + admin quotes)
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS inquiry_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  inquiry_id TEXT NOT NULL REFERENCES inquiries(id),
  sender_type TEXT NOT NULL CHECK (sender_type IN ('customer', 'admin')),
  sender_id TEXT,
  content TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_inq_msg_inquiry ON inquiry_messages(inquiry_id, created_at);

CREATE TABLE IF NOT EXISTS inquiry_quotes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  inquiry_id TEXT NOT NULL REFERENCES inquiries(id),
  filename TEXT NOT NULL,
  r2_key TEXT NOT NULL,
  size INTEGER NOT NULL DEFAULT 0,
  mime TEXT NOT NULL DEFAULT 'application/pdf',
  uploaded_by TEXT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_inq_quote_inquiry ON inquiry_quotes(inquiry_id);