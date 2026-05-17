/**
 * admin_audit_log writer with hash-chain integrity protection.
 * Every mutation logs one row with a SHA-256 chain hash linking to the
 * previous entry, making tampering detectable.
 *
 * Schema:
 *   admin_email TEXT, action TEXT, target_type TEXT, detail TEXT, ip TEXT,
 *   chain_hash TEXT, prev_hash TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP
 */

export type AuditAction =
  | 'cms.create'
  | 'cms.update'
  | 'cms.delete'
  | 'media.upload'
  | 'media.delete'
  | 'inquiry.create'
  | 'inquiry.update'
  | 'inquiry.note'
  | 'inquiry.message'
  | 'inquiry.quote'
  | 'inquiry.assign'
  | 'inquiry.auto_assign'
  | 'comment.create'
  | 'comment.update'
  | 'comment.delete'
  | 'deploy.trigger'
  | 'settings.update'
  | 'user.create'
  | 'user.update'
  | 'user.delete'
  | 'translation.create'
  | 'translation.update'
  | 'translation.delete'
  | 'notification.create'
  | 'notification.update'
  | 'notification.delete'
  | 'api_config.create'
  | 'api_config.update'
  | 'api_config.delete';

export type AuditTarget =
  | 'product' | 'news' | 'faq' | 'media'
  | 'inquiry' | 'comment' | 'system' | 'settings'
  | 'user' | 'translation';

export const AUDIT_ACTIONS = {
  CMS_CREATE: 'cms.create',
  CMS_UPDATE: 'cms.update',
  CMS_DELETE: 'cms.delete',
  MEDIA_UPLOAD: 'media.upload',
  MEDIA_DELETE: 'media.delete',
  INQUIRY_CREATE: 'inquiry.create',
  INQUIRY_UPDATE: 'inquiry.update',
  INQUIRY_NOTE: 'inquiry.note',
  INQUIRY_MESSAGE: 'inquiry.message',
  INQUIRY_QUOTE: 'inquiry.quote',
  INQUIRY_ASSIGN: 'inquiry.assign',
  COMMENT_CREATE: 'comment.create',
  COMMENT_UPDATE: 'comment.update',
  COMMENT_DELETE: 'comment.delete',
  DEPLOY_TRIGGER: 'deploy.trigger',
  SETTINGS_UPDATE: 'settings.update',
  USER_CREATE: 'user.create',
  USER_UPDATE: 'user.update',
  USER_DELETE: 'user.delete',
  TRANSLATION_CREATE: 'translation.create',
  TRANSLATION_UPDATE: 'translation.update',
  TRANSLATION_DELETE: 'translation.delete',
  NOTIFICATION_CREATE: 'notification.create',
  NOTIFICATION_UPDATE: 'notification.update',
  NOTIFICATION_DELETE: 'notification.delete',
  API_CONFIG_CREATE: 'api_config.create',
  API_CONFIG_UPDATE: 'api_config.update',
  API_CONFIG_DELETE: 'api_config.delete',
} as const;

export const AUDIT_TARGETS = {
  PRODUCT: 'product',
  NEWS: 'news',
  FAQ: 'faq',
  MEDIA: 'media',
  INQUIRY: 'inquiry',
  COMMENT: 'comment',
  SYSTEM: 'system',
  SETTINGS: 'settings',
  USER: 'user',
  TRANSLATION: 'translation',
} as const;

export interface AuditEntry {
  adminEmail: string;
  action: AuditAction;
  targetType: AuditTarget;
  detail?: Record<string, unknown>;
  ip?: string;
}

export async function writeAudit(db: D1Database, entry: AuditEntry): Promise<void> {
  const detailJson = entry.detail ? JSON.stringify(entry.detail) : null;

  const prev = await db
    .prepare('SELECT chain_hash FROM admin_audit_log ORDER BY created_at DESC LIMIT 1')
    .first<{ chain_hash: string | null }>();
  const prevHash = prev?.chain_hash ?? null;

  const encoder = new TextEncoder();
  const payload = [
    entry.adminEmail,
    entry.action,
    entry.targetType,
    detailJson ?? '',
    entry.ip ?? '',
    prevHash ?? '',
  ].join('|');
  const hashBuffer = await crypto.subtle.digest('SHA-256', encoder.encode(payload));
  const chainHash = Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  await db
    .prepare(
      'INSERT INTO admin_audit_log (admin_email, action, target_type, detail, ip, chain_hash, prev_hash) VALUES (?, ?, ?, ?, ?, ?, ?)',
    )
    .bind(entry.adminEmail, entry.action, entry.targetType, detailJson, entry.ip ?? null, chainHash, prevHash)
    .run();
}

export function writeAuditAsync(db: D1Database, entry: AuditEntry, ctx: ExecutionContext): void {
  ctx.waitUntil(writeAudit(db, entry));
}