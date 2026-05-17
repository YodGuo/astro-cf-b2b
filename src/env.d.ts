/// <reference types="astro/client" />
/// <reference types="@cloudflare/workers-types" />

interface Window {
  __WHATSAPP_NUMBER__?: string;
  __openLanguageModal?: () => void;
}

declare namespace App {
  interface Locals {
    cfContext: ExecutionContext;
    /** Populated by src/middleware.ts on /admin/* routes after auth. */
    user?: {
      id: string;
      email: string;
      name: string;
      role: string;
    };
  }
}

// Cloudflare env bindings — typed under the Cloudflare namespace so that
// `import { env } from "cloudflare:workers"` infers our shape automatically.
declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    KV: KVNamespace;
    EMAIL_QUEUE: Queue;
    NOTIFY_QUEUE: Queue;
    R2: R2Bucket;

    BETTER_AUTH_SECRET: string;
    RESEND_API_KEY: string;
    RESEND_DOMAIN: string;
    TURNSTILE_SITE_KEY: string;
    TURNSTILE_SECRET_KEY: string;
    AKISMET_API_KEY: string;
    GITHUB_TOKEN: string;
    GITHUB_REPO: string;
    ACCOUNT_ID: string;
    R2_PUBLIC_URL: string;
    WEBHOOK_ENCRYPT_KEY: string;
    /** e.g. https://b2b.example.com — also drives sitemap/canonical/OG. */
    PUBLIC_SITE_URL: string;
    /** Domain separation: public-facing domain (e.g. b2b.example.com). */
    PUBLIC_DOMAIN?: string;
    /** Domain separation: admin-only domain (e.g. admin.b2b.example.com). */
    ADMIN_DOMAIN?: string;
    /** Comma-separated extra origins allowed by the API CORS layer. */
    ALLOWED_ORIGINS?: string;
    DEEPSEEK_API_KEY: string;
    DEEPSEEK_BASE_URL?: string;
    TONGYI_API_KEY?: string;
    UNSPLASH_ACCESS_KEY?: string;
    GSC_CLIENT_EMAIL?: string;
    GSC_PRIVATE_KEY?: string;
    GSC_SITE_URL?: string;
  }
}

// Re-export at the global scope for code that historically referred to `Env`
// (e.g. Hono<{ Bindings: Env }>).
type Env = Cloudflare.Env;
