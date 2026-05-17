import { Resend } from 'resend';

interface InquiryConfirmPayload {
  type: 'inquiry-confirm';
  inquiryId: number;
  customerEmail: string;
  customerName: string;
}

interface CommentPendingPayload {
  type: 'comment-pending';
  commentId: number;
  postSlug: string;
  authorEmail: string;
}

interface QuoteReadyPayload {
  type: 'quote-ready';
  inquiryId: number;
  customerEmail: string;
  customerName: string;
  noteContent: string;
}

interface PasswordResetPayload {
  type: 'password-reset';
  email: string;
  name: string;
  url: string;
  token: string;
}

interface EmailVerificationPayload {
  type: 'email-verification';
  email: string;
  name: string;
  url: string;
  token: string;
}

export type EmailPayload = InquiryConfirmPayload | CommentPendingPayload | QuoteReadyPayload | PasswordResetPayload | EmailVerificationPayload;

function inquiryConfirmHtml(p: InquiryConfirmPayload): string {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width,initial-scale=1.0" /></head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;padding:40px 0">
<tr><td align="center">
<table width="600" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.08)">
  <tr><td style="background:linear-gradient(135deg,#0f172a,#1e293b);padding:32px 40px">
    <h1 style="margin:0;color:#f8fafc;font-size:22px;font-weight:600">Inquiry Received</h1>
    <p style="margin:8px 0 0;color:#94a3b8;font-size:14px">Thank you for reaching out</p>
  </td></tr>
  <tr><td style="padding:32px 40px">
    <p style="margin:0 0 16px;color:#334155;font-size:15px;line-height:1.6">Hi ${escapeHtml(p.customerName)},</p>
    <p style="margin:0 0 24px;color:#475569;font-size:14px;line-height:1.7">
      We have received your inquiry <strong style="color:#0f172a">#${p.inquiryId}</strong>.
      Our team will review it and get back to you within 24 hours.
    </p>
    <table width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;border-radius:8px;padding:16px 20px;margin-bottom:24px">
      <tr><td style="color:#64748b;font-size:13px">
        <strong style="color:#334155">Inquiry ID:</strong> ${p.inquiryId}<br/>
        <strong style="color:#334155">Email:</strong> ${escapeHtml(p.customerEmail)}
      </td></tr>
    </table>
    <p style="margin:0;color:#94a3b8;font-size:12px">
      This is an automated confirmation. Please do not reply to this email.
    </p>
  </td></tr>
  <tr><td style="border-top:1px solid #e2e8f0;padding:20px 40px;text-align:center">
    <p style="margin:0;color:#94a3b8;font-size:12px">&copy; ${new Date().getFullYear()} B2B Manufacturing. All rights reserved.</p>
  </td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

function commentPendingHtml(p: CommentPendingPayload): string {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width,initial-scale=1.0" /></head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;padding:40px 0">
<tr><td align="center">
<table width="600" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.08)">
  <tr><td style="background:linear-gradient(135deg,#0f172a,#1e293b);padding:32px 40px">
    <h1 style="margin:0;color:#f8fafc;font-size:22px;font-weight:600">Comment Submitted</h1>
    <p style="margin:8px 0 0;color:#94a3b8;font-size:14px">Pending review</p>
  </td></tr>
  <tr><td style="padding:32px 40px">
    <p style="margin:0 0 24px;color:#475569;font-size:14px;line-height:1.7">
      Your comment on <strong style="color:#0f172a">${escapeHtml(p.postSlug)}</strong> has been submitted and is pending review.
      It will appear on the site once approved by our moderation team.
    </p>
    <table width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;border-radius:8px;padding:16px 20px;margin-bottom:24px">
      <tr><td style="color:#64748b;font-size:13px">
        <strong style="color:#334155">Comment ID:</strong> ${p.commentId}<br/>
        <strong style="color:#334155">Post:</strong> ${escapeHtml(p.postSlug)}
      </td></tr>
    </table>
    <p style="margin:0;color:#94a3b8;font-size:12px">
      This is an automated notification. Please do not reply to this email.
    </p>
  </td></tr>
  <tr><td style="border-top:1px solid #e2e8f0;padding:20px 40px;text-align:center">
    <p style="margin:0;color:#94a3b8;font-size:12px">&copy; ${new Date().getFullYear()} B2B Manufacturing. All rights reserved.</p>
  </td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function passwordResetHtml(p: PasswordResetPayload, siteUrl: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width,initial-scale=1.0" /></head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;padding:40px 0">
<tr><td align="center">
<table width="600" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.08)">
  <tr><td style="background:linear-gradient(135deg,#0f172a,#1e293b);padding:32px 40px">
    <h1 style="margin:0;color:#f8fafc;font-size:22px;font-weight:600">Reset Your Password</h1>
    <p style="margin:8px 0 0;color:#94a3b8;font-size:14px">Password reset request</p>
  </td></tr>
  <tr><td style="padding:32px 40px">
    <p style="margin:0 0 16px;color:#334155;font-size:15px;line-height:1.6">Hi ${escapeHtml(p.name)},</p>
    <p style="margin:0 0 24px;color:#475569;font-size:14px;line-height:1.7">
      We received a request to reset your password. Click the button below to set a new password.
      This link will expire in 1 hour.
    </p>
    <div style="text-align:center;margin-bottom:24px">
      <a href="${p.url}"
         style="display:inline-block;background:#2563eb;color:#fff;padding:14px 32px;border-radius:8px;text-decoration:none;font-size:15px;font-weight:500">
        Reset Password →
      </a>
    </div>
    <p style="margin:0 0 16px;color:#94a3b8;font-size:12px">
      If you didn't request this, you can safely ignore this email.
    </p>
    <p style="margin:0;color:#94a3b8;font-size:12px">
      Button not working? Copy this link:<br/>
      <span style="color:#64748b">${escapeHtml(p.url)}</span>
    </p>
  </td></tr>
  <tr><td style="border-top:1px solid #e2e8f0;padding:20px 40px;text-align:center">
    <p style="margin:0;color:#94a3b8;font-size:12px">&copy; ${new Date().getFullYear()} B2B Manufacturing. All rights reserved.</p>
  </td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

function emailVerificationHtml(p: EmailVerificationPayload, siteUrl: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width,initial-scale=1.0" /></head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;padding:40px 0">
<tr><td align="center">
<table width="600" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.08)">
  <tr><td style="background:linear-gradient(135deg,#0f172a,#1e293b);padding:32px 40px">
    <h1 style="margin:0;color:#f8fafc;font-size:22px;font-weight:600">Verify Your Email</h1>
    <p style="margin:8px 0 0;color:#94a3b8;font-size:14px">Welcome to B2B Manufacturing</p>
  </td></tr>
  <tr><td style="padding:32px 40px">
    <p style="margin:0 0 16px;color:#334155;font-size:15px;line-height:1.6">Hi ${escapeHtml(p.name)},</p>
    <p style="margin:0 0 24px;color:#475569;font-size:14px;line-height:1.7">
      Thank you for creating an account. Please verify your email address by clicking the button below.
    </p>
    <div style="text-align:center;margin-bottom:24px">
      <a href="${p.url}"
         style="display:inline-block;background:#2563eb;color:#fff;padding:14px 32px;border-radius:8px;text-decoration:none;font-size:15px;font-weight:500">
        Verify Email →
      </a>
    </div>
    <p style="margin:0;color:#94a3b8;font-size:12px">
      Button not working? Copy this link:<br/>
      <span style="color:#64748b">${escapeHtml(p.url)}</span>
    </p>
  </td></tr>
  <tr><td style="border-top:1px solid #e2e8f0;padding:20px 40px;text-align:center">
    <p style="margin:0;color:#94a3b8;font-size:12px">&copy; ${new Date().getFullYear()} B2B Manufacturing. All rights reserved.</p>
  </td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

function quoteReadyHtml(p: QuoteReadyPayload, siteUrl: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width,initial-scale=1.0" /></head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;padding:40px 0">
<tr><td align="center">
<table width="600" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.08)">
  <tr><td style="background:linear-gradient(135deg,#065f46,#059669);padding:32px 40px">
    <h1 style="margin:0;color:#f0fdf4;font-size:22px;font-weight:600">Quote Ready</h1>
    <p style="margin:8px 0 0;color:#a7f3d0;font-size:14px">Response to your inquiry #${p.inquiryId}</p>
  </td></tr>
  <tr><td style="padding:32px 40px">
    <p style="margin:0 0 16px;color:#334155;font-size:15px">Hi ${escapeHtml(p.customerName)},</p>
    <p style="margin:0 0 24px;color:#475569;font-size:14px;line-height:1.7">
      Our sales team has responded to your inquiry:
    </p>
    <div style="background:#f0fdf4;border-left:4px solid #059669;padding:16px 20px;margin-bottom:24px;border-radius:0 8px 8px 0">
      <p style="margin:0;color:#334155;font-size:14px;line-height:1.7;white-space:pre-wrap">${escapeHtml(p.noteContent)}</p>
    </div>
    <a href="${siteUrl}/account/inquiries/${p.inquiryId}"
       style="display:inline-block;background:#059669;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-size:14px;font-weight:500">
      View Full Response →
    </a>
  </td></tr>
  <tr><td style="border-top:1px solid #e2e8f0;padding:20px 40px;text-align:center">
    <p style="margin:0;color:#94a3b8;font-size:12px">&copy; ${new Date().getFullYear()} B2B Manufacturing. All rights reserved.</p>
  </td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

export async function handleEmailBatch(
  batch: MessageBatch<EmailPayload>,
  env: { RESEND_API_KEY: string; SENDER_EMAIL: string; PUBLIC_SITE_URL: string },
): Promise<void> {
  const resend = new Resend(env.RESEND_API_KEY);
  for (const msg of batch.messages) {
    const p = msg.body;
    try {
      let subject: string;
      let html: string;
      let to: string;

      switch (p.type) {
        case 'inquiry-confirm':
          subject = `Inquiry #${p.inquiryId} Received — B2B Manufacturing`;
          html = inquiryConfirmHtml(p);
          to = p.customerEmail;
          break;
        case 'comment-pending':
          subject = `Comment Submitted — Pending Review`;
          html = commentPendingHtml(p);
          to = p.authorEmail;
          break;
        case 'quote-ready':
          subject = `Quote Ready — Response to Inquiry #${p.inquiryId}`;
          html = quoteReadyHtml(p, env.PUBLIC_SITE_URL);
          to = p.customerEmail;
          break;
        case 'password-reset':
          subject = `Reset Your Password — B2B Manufacturing`;
          html = passwordResetHtml(p, env.PUBLIC_SITE_URL);
          to = p.email;
          break;
        case 'email-verification':
          subject = `Verify Your Email — B2B Manufacturing`;
          html = emailVerificationHtml(p, env.PUBLIC_SITE_URL);
          to = p.email;
          break;
        default:
          console.error(`Unknown email type`);
          msg.ack();
          continue;
      }

      await resend.emails.send({
        from: env.SENDER_EMAIL,
        to,
        subject,
        html,
        replyTo: env.SENDER_EMAIL,
      });
      msg.ack();
    } catch (err) {
      console.error(`Email failed:`, err);
      msg.retry({ delaySeconds: 60 });
    }
  }
}