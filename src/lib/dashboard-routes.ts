import { Hono } from 'hono';
import { requireAdmin } from './middleware/requireAdmin';

type Variables = {
  admin: { id: string; email: string; name: string };
  ip: string;
};

export const dashboardRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

dashboardRoutes.use('*', requireAdmin());

dashboardRoutes.get('/', async (c) => {
  const today = new Date().toISOString().slice(0, 10);

  const [
    todayInquiries,
    openInquiries,
    pendingComments,
    totalProducts,
    publishedProducts,
    totalNews,
    publishedNews,
    todayAuditWrites,
    totalUsers,
  ] = await Promise.all([
    c.env.DB
      .prepare("SELECT COUNT(*) AS n FROM inquiries WHERE date(created_at) = ?")
      .bind(today)
      .first<{ n: number }>(),
    c.env.DB
      .prepare("SELECT COUNT(*) AS n FROM inquiries WHERE status IN ('new','processing')")
      .first<{ n: number }>(),
    c.env.DB
      .prepare("SELECT COUNT(*) AS n FROM comments WHERE status = 'pending'")
      .first<{ n: number }>(),
    c.env.DB
      .prepare('SELECT COUNT(*) AS n FROM cms_products')
      .first<{ n: number }>(),
    c.env.DB
      .prepare("SELECT COUNT(*) AS n FROM cms_products WHERE status = 'published'")
      .first<{ n: number }>(),
    c.env.DB
      .prepare('SELECT COUNT(*) AS n FROM cms_news')
      .first<{ n: number }>(),
    c.env.DB
      .prepare("SELECT COUNT(*) AS n FROM cms_news WHERE status = 'published'")
      .first<{ n: number }>(),
    c.env.DB
      .prepare("SELECT COUNT(*) AS n FROM admin_audit_log WHERE date(created_at) = ?")
      .bind(today)
      .first<{ n: number }>(),
    c.env.DB
      .prepare('SELECT COUNT(*) AS n FROM user')
      .first<{ n: number }>(),
  ]);

  return c.json({
    todayInquiries: todayInquiries?.n ?? 0,
    openInquiries: openInquiries?.n ?? 0,
    pendingComments: pendingComments?.n ?? 0,
    totalProducts: totalProducts?.n ?? 0,
    publishedProducts: publishedProducts?.n ?? 0,
    totalNews: totalNews?.n ?? 0,
    publishedNews: publishedNews?.n ?? 0,
    todayAuditWrites: todayAuditWrites?.n ?? 0,
    totalUsers: totalUsers?.n ?? 0,
  });
});