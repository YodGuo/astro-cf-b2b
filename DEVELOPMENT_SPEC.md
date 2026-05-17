# B2B 独立站 · 开发规格说明书 v4.0-v5.0

> 基于 ARCHITECTURE_REFACTOR_PLAN.md + PLAN_v5.0.md + SPEC_M5_inquiry-kanban-sla.md + 全量代码审查
> 生成日期：2026-05-16

---

## 目录

- [Part A · 现状基线](#part-a--现状基线)
  - [A.6 主题 UI 系统现状评估](#a6-主题-ui-系统现状评估)
  - [A.6.5 功能完整性总览](#a65-功能完整性总览)
- [Part B · 架构重构 v4.0（9 阶段 + Design Token 层）](#part-b--架构重构-v40)
- [Part C · 产品演进 v5.0（16 模块）](#part-c--产品演进-v50)
- [Part D · M5 询盘看板+SLA（详细实现）](#part-d--m5-询盘看板sla)
- [Part E · 数据模型全览](#part-e--数据模型全览)
- [Part F · API 接口全览](#part-f--api-接口全览)
- [Part G · 前端组件全览](#part-g--前端组件全览)
- [Part H · 部署与运维](#part-h--部署与运维)
- [Part I · 24 周执行路线图（已调整优先级）](#part-i--24-周执行路线图)

---

## Part A · 现状基线

### A.1 技术栈

| 层 | 技术 | 版本 |
|---|---|---|
| 框架 | Astro (SSG + SSR) | 6.x |
| API | Hono | 4.x |
| 数据库 | Cloudflare D1 | — |
| 缓存 | Cloudflare KV | — |
| 存储 | Cloudflare R2 | — |
| 消息队列 | Cloudflare Queues | — |
| 认证 | Better Auth | 1.x |
| 前端 | Preact (compat mode) | 10.x |
| CSS | Tailwind CSS | 4.x |
| 邮件 | Resend | 6.x |
| AI | OpenAI SDK → DeepSeek | 4.x |
| 测试 | Vitest + Playwright | 3.x / 1.59 |
| 部署 | Wrangler Pages | 4.x |

### A.2 当前目录结构

```
src/
├── core/                    # 共享内核（阶段 0 已建骨架）
│   ├── errors.ts            # AppError 体系（7 种子类）
│   ├── http.ts              # Hono 工厂 + Page<T> 泛型
│   └── logger.ts            # 结构化 JSON 日志
├── lib/                     # 30+ 文件平铺（待重构）
│   ├── hono.ts              # 主路由入口，挂载所有子路由
│   ├── auth.ts              # Better Auth 工厂
│   ├── cms-routes.ts        # CMS CRUD（~800 行，含 SQL）
│   ├── cms-schemas.ts       # 字段描述符 + Zod schema
│   ├── inquiry-routes.ts    # 询盘提交 + 管理（~500 行）
│   ├── inquiry-schemas.ts   # 询盘 Zod schema
│   ├── inquiry-sla.ts       # SLA 计算 + D1 读写（M5 部分完成）
│   ├── comment-routes.ts    # 评论提交 + 管理
│   ├── comment-schemas.ts   # 评论 Zod schema
│   ├── account-routes.ts    # 客户门户 API
│   ├── ai-routes.ts         # AI 文章生成
│   ├── seo-agent.ts         # DeepSeek SEO 文章生成器
│   ├── seo-routes.ts        # SEO 仪表盘 API
│   ├── gsc-routes.ts        # GSC 数据同步
│   ├── dashboard-routes.ts  # 管理仪表盘统计
│   ├── user-routes.ts       # 用户管理 CRUD
│   ├── notification-routes.ts # 通知渠道配置
│   ├── api-config-routes.ts # 第三方 API 密钥管理
│   ├── translation-routes.ts # 翻译管理
│   ├── webhook-routes.ts    # Webhook 配置
│   ├── revision-routes.ts   # CMS 版本历史
│   ├── settings.ts          # 站点设置（D1+KV+JSON 三源）
│   ├── audit.ts             # 审计日志（hash-chain）
│   ├── security.ts          # Turnstile + Akismet
│   ├── domain-guard.ts      # 域名隔离中间件
│   ├── content.ts           # SSG 内容加载器
│   ├── translations.ts      # SSG 翻译加载器
│   ├── markdown.ts          # Markdown 渲染
│   ├── sanitize.ts          # HTML 净化
│   ├── countries.ts         # 国家代码
│   ├── image-generator.ts   # AI 图片生成（通义万相/Unsplash）
│   └── middleware/
│       ├── requireAdmin.ts  # Hono admin 鉴权
│       └── requireAuth.ts   # Hono 通用鉴权
├── components/
│   ├── admin/               # 15+ 后台组件
│   │   ├── Dashboard.tsx
│   │   ├── InquiryList.tsx
│   │   ├── InquiryDetail.tsx
│   │   ├── ContentList.tsx
│   │   ├── ContentEditor.tsx
│   │   ├── CommentList.tsx
│   │   ├── CustomerList.tsx
│   │   ├── UserManager.tsx
│   │   ├── MediaLibrary.tsx
│   │   ├── SettingsForm.tsx
│   │   ├── SEODashboard.tsx
│   │   ├── KeywordTable.tsx
│   │   ├── TechnicalHealth.tsx
│   │   ├── AIArticleGenerator.tsx
│   │   ├── AIContentStats.tsx
│   │   ├── ApiConfigManager.tsx
│   │   ├── TranslationManager.tsx
│   │   ├── NotificationConfig.tsx
│   │   ├── AuditLogList.tsx
│   │   ├── ContentPerformance.tsx
│   │   ├── DeployButton.tsx
│   │   ├── ImagePicker.tsx
│   │   ├── MarkdownEditor.tsx
│   │   ├── ThemeSwitcher.tsx
│   │   ├── Sidebar.astro
│   │   └── useMedia.ts
│   └── public/              # 前台组件
│       ├── Header.astro
│       ├── Footer.astro
│       ├── ClientScript.astro
│       ├── InquiryForm.tsx
│       ├── CommentSection.tsx
│       ├── ProductFilter.tsx
│       ├── ProductGallery.tsx
│       ├── ProductCompare.tsx
│       ├── SearchModal.tsx
│       ├── LanguageModal.tsx
│       ├── BasketIcon.tsx
│       ├── TurnstileWidget.tsx
│       └── WhatsAppButton.astro
├── pages/                   # Astro 文件路由
│   ├── index.astro          # 首页（SSG）
│   ├── products/[slug].astro
│   ├── news/[slug].astro
│   ├── faq/index.astro
│   ├── about/index.astro
│   ├── inquiry/index.astro
│   ├── search.astro
│   ├── compare.astro
│   ├── tag/[tag].astro
│   ├── og.png.ts
│   ├── account/             # 客户门户页面
│   ├── admin/               # 后台管理页面
│   └── api/[...route].ts    # Hono 入口
├── layouts/
│   ├── BaseLayout.astro
│   ├── PublicLayout.astro
│   └── AdminLayout.astro
├── i18n/config.ts
├── styles/global.css
├── middleware.ts             # Astro 中间件（会话注入+重定向）
├── content.config.ts
└── env.d.ts                 # Cloudflare 绑定类型

workers/
└── consumer/                # 队列消费者
    ├── src/index.ts         # 入口 + SLA cron
    ├── src/email.ts         # Resend 邮件模板
    └── src/notification.ts  # Slack/Discord/WeCom 通知

migrations/
├── consolidated.sql         # 完整 schema（合并 0001-0007）
└── 0009_inquiry_sla.sql     # M5 SLA 字段
```

### A.3 当前数据库表（18 张）

| 表 | 用途 | 行数估计 |
|---|---|---|
| `user` | Better Auth 用户 | < 100 |
| `session` | 会话 | < 500 |
| `account` | 认证账户 | < 100 |
| `verification` | 邮箱验证 | < 100 |
| `cms_products` | 产品内容 | < 500 |
| `cms_news` | 新闻内容 | < 200 |
| `cms_faq` | FAQ 内容 | < 100 |
| `inquiries` | 询盘主表 | < 1000 |
| `inquiry_items` | 询盘产品行 | < 5000 |
| `inquiry_notes` | 询盘备注 | < 2000 |
| `inquiry_attachments` | 询盘附件 | < 500 |
| `inquiry_assignments` | 分派历史（M5 新增） | < 1000 |
| `comments` | 新闻评论 | < 500 |
| `site_settings` | 站点配置 | < 50 |
| `admin_audit_log` | 审计日志 | < 10000 |
| `notification_configs` | 通知渠道 | < 10 |
| `api_configs` | API 密钥 | < 20 |
| `translations` | i18n 翻译 | < 200 |
| `seo_keywords` | SEO 关键词 | < 5000 |
| `seo_page_performance` | SEO 页面表现 | < 500 |
| `cms_revisions` | CMS 版本历史 | < 1000 |
| `webhook_configs` | Webhook 配置 | < 10 |
| `user_basket` | 用户购物篮 | < 100 |
| `session_revocations` | 会话吊销 | < 100 |
| `email_daily_count` | 邮件日计数 | < 365 |

### A.4 当前 API 端点（~60 个）

| 前缀 | 端点 | 鉴权 |
|---|---|---|
| `/api/health` | GET | 无 |
| `/api/inquiry` | POST (提交), POST /upload | 无（honeypot+限流） |
| `/api/comments` | GET, POST | 无（honeypot+限流） |
| `/api/translations/:locale` | GET | 无 |
| `/api/account/*` | stats, inquiries, profile, password | requireAuth |
| `/api/admin/cms/:collection` | CRUD + export | requireAdmin |
| `/api/admin/inquiries` | CRUD + notes + messages + export | requireAdmin |
| `/api/admin/comments` | CRUD | requireAdmin |
| `/api/admin/dashboard` | GET | requireAdmin |
| `/api/admin/users` | CRUD | requireAdmin |
| `/api/admin/notifications` | CRUD | requireAdmin |
| `/api/admin/api-configs` | CRUD | requireAdmin |
| `/api/admin/translations` | CRUD + export | requireAdmin |
| `/api/admin/webhooks` | CRUD | requireAdmin |
| `/api/admin/revisions/:collection/:slug` | GET, POST restore | requireAdmin |
| `/api/admin/seo/*` | overview, keywords, pages, sync | requireAdmin |
| `/api/admin/ai/*` | generate-article, generate-batch, stats | requireAdmin |
| `/api/auth/*` | Better Auth 全量 | Better Auth 内置 |

### A.5 当前已完成的功能

- [x] 多语言站点（en/zh）SSG + SSR
- [x] CMS 内容管理（products/news/faq + 版本历史）
- [x] 询盘提交（honeypot + Turnstile + Akismet + 附件上传）
- [x] 询盘管理（列表/详情/状态变更/备注/消息/CSV 导出）
- [x] 评论系统（提交 + 审核）
- [x] 客户门户（登录/注册/密码重置/询盘历史）
- [x] 管理仪表盘（基础统计）
- [x] 用户管理（CRUD + 角色）
- [x] 站点设置（D1+KV+JSON 三源）
- [x] 审计日志（hash-chain 防篡改）
- [x] 通知渠道（Slack/Discord/WeCom webhook）
- [x] 邮件通知（Resend 模板）
- [x] SEO 仪表盘（GSC 同步 + 关键词追踪）
- [x] AI 文章生成（DeepSeek + 通义万相/Unsplash 配图）
- [x] API 密钥管理
- [x] 翻译管理
- [x] Webhook 配置
- [x] 域名隔离（public/admin 双域）
- [x] M5 SLA 基础（inquiry-sla.ts 纯函数 + 0009 迁移 + cron）
- [x] 产品对比 + 购物篮（前端组件已有）

### A.6 主题 UI 系统现状评估

#### A.6.1 已具备的能力

| 能力 | 覆盖范围 | 实现方式 |
|---|---|---|
| 品牌色主题定义 | 8 套（default/industrial/tech-dark/emerald/rose/amber/cyan/violet） | `global.css` 中 `[data-theme="..."]` 定义 `--color-brand-*` |
| 后台 UI 主题 | 6 套（default/light/dark/ocean/forest/berry） | `AdminLayout.astro` 中 `--admin-*` CSS 变量 + `ThemeSwitcher.tsx` |
| 后台主题持久化 | cookie `admin-theme` | `ThemeSwitcher.tsx` 写入 cookie，`AdminLayout.astro` 读取 |
| Tailwind v4 `@theme` | 基础 design tokens | `--color-brand-*`, `--radius-base`, `--font-sans`, `--font-mono` |

#### A.6.2 关键缺陷

**1. 公共页面的主题切换是"假"的**

`global.css` 定义了 8 套 `--color-brand-*`，但 **34 个组件文件中有 1047 处硬编码 Tailwind 颜色**（`text-gray-700`、`bg-blue-600`、`border-gray-100` 等），这些是 Tailwind 内置色值，**不会随 `data-theme` 变化**。

```css
/* global.css 定义了这些 —— 但组件里几乎没人用 */
[data-theme="emerald"] {
  --color-brand-500: #10b981;  /* 定义了但组件里写的是 text-blue-600 */
}
```

```tsx
// 组件里实际写的是硬编码 —— 主题切换无效
<button class="bg-blue-600 text-white">  // 永远是蓝色，不会变绿
```

**2. 公共页面无主题切换入口**

`PublicLayout.astro` 和 `BaseLayout.astro` 都硬编码 `data-theme="default"`，前台用户无法切换主题，也没有 cookie 读取逻辑。

**3. 缺少语义化 Design Token 层**

当前只有 `--color-brand-*`（品牌色阶），缺少：

| 缺失的 Token | 说明 | 当前替代（硬编码） |
|---|---|---|
| `--color-surface` | 卡片/容器背景 | `bg-white` |
| `--color-surface-secondary` | 次级背景 | `bg-gray-50` |
| `--color-text-primary` | 主文字色 | `text-gray-900` |
| `--color-text-secondary` | 次级文字色 | `text-gray-500` |
| `--color-text-muted` | 弱化文字色 | `text-gray-400` |
| `--color-border` | 边框色 | `border-gray-100` / `border-gray-200` |
| `--color-accent` | 强调色（链接/按钮） | `text-blue-600` |
| `--color-accent-hover` | 强调色悬停 | `hover:bg-blue-700` |
| `--color-success` | 成功色 | `text-green-600` |
| `--color-warning` | 警告色 | `text-amber-600` |
| `--color-danger` | 危险色 | `text-red-600` |
| `--shadow-card` | 卡片阴影 | `shadow-sm` |
| `--shadow-card-hover` | 卡片悬停阴影 | 内联 box-shadow |
| `--radius-sm/md/lg/xl` | 圆角层级 | `rounded-lg` / `rounded-xl` |

**4. 前后台 Token 体系割裂**

后台用 `--admin-bg`、`--admin-surface`、`--admin-text` 等，前台用 Tailwind 硬编码，两套体系不互通。如果未来要做统一品牌定制（比如客户要求整体换成自家品牌色），需要改两套完全不同的东西。

#### A.6.3 结论与建议

| 维度 | 评估 |
|---|---|
| **是否需要主题系统** | **强烈建议添加**，但分两期做 |
| **短期（Week 1-4）** | 架构重构期间建立语义化 Design Token 层，组件迁移时顺带替换 1047 处硬编码颜色 |
| **长期（Week 21-22）** | 完整主题平台：品牌定制面板 + 主题市场 + 客户端主题 + 白标模式 |
| **最大风险** | 1047 处硬编码颜色是定时炸弹，越晚改成本越高 |
| **最佳时机** | 架构重构阶段（Week 1-4），组件迁移时顺带替换颜色引用，边际成本极低 |

#### A.6.4 目标 Token 体系设计

```
src/ui/styles/
├── tokens.css              # 语义化 CSS 变量（--color-surface, --color-text, ...）
├── themes/
│   ├── default.css         # 默认蓝色主题
│   ├── dark.css            # 暗色主题
│   ├── industrial.css      # 工业风主题
│   ├── emerald.css         # 翡翠绿主题
│   ├── rose.css            # 玫瑰红主题
│   ├── amber.css           # 琥珀色主题
│   ├── cyan.css            # 青色主题
│   └── violet.css          # 紫罗兰主题
└── utilities.css           # 替代 tech-card/tech-btn 的语义化工具类
```

```css
/* tokens.css — 语义层（所有主题共享的变量名，值由主题覆盖） */
:root {
  --color-surface: #ffffff;
  --color-surface-secondary: #f8fafc;
  --color-text-primary: #1e293b;
  --color-text-secondary: #64748b;
  --color-text-muted: #94a3b8;
  --color-border: #e2e8f0;
  --color-border-light: #f1f5f9;
  --color-accent: var(--color-brand-600);
  --color-accent-hover: var(--color-brand-700);
  --color-accent-light: var(--color-brand-50);
  --color-success: #10b981;
  --color-warning: #f59e0b;
  --color-danger: #ef4444;
  --shadow-card: 0 1px 3px rgba(0,0,0,0.04), 0 1px 2px rgba(0,0,0,0.02);
  --shadow-card-hover: 0 4px 12px rgba(0,0,0,0.06), 0 2px 4px rgba(0,0,0,0.04);
  --shadow-modal: 0 20px 60px rgba(0,0,0,0.15);
  --radius-sm: 0.375rem;
  --radius-md: 0.5rem;
  --radius-lg: 0.75rem;
  --radius-xl: 1rem;
}

/* dark.css — 暗色覆盖（只需覆盖颜色变量，组件代码零改动） */
[data-theme="dark"] {
  --color-surface: #1e293b;
  --color-surface-secondary: #0f172a;
  --color-text-primary: #f1f5f9;
  --color-text-secondary: #94a3b8;
  --color-text-muted: #64748b;
  --color-border: #334155;
  --color-border-light: #1e293b;
}
```

然后在 Tailwind v4 中注册为 utility，组件迁移时替换：

```css
/* global.css — Tailwind v4 @theme 注册 */
@theme {
  --color-surface: var(--color-surface);
  --color-surface-secondary: var(--color-surface-secondary);
  --color-text-primary: var(--color-text-primary);
  --color-text-secondary: var(--color-text-secondary);
  --color-text-muted: var(--color-text-muted);
  --color-border: var(--color-border);
  --color-border-light: var(--color-border-light);
  --color-accent: var(--color-accent);
  --color-accent-hover: var(--color-accent-hover);
  --color-accent-light: var(--color-accent-light);
  --color-success: var(--color-success);
  --color-warning: var(--color-warning);
  --color-danger: var(--color-danger);
}
```

```tsx
// 迁移前（硬编码，主题切换无效）
<div class="bg-white border border-gray-100 rounded-xl shadow-sm p-5">
  <h3 class="text-gray-900 font-semibold">Title</h3>
  <p class="text-gray-500 text-sm">Description</p>
  <button class="bg-blue-600 text-white rounded-lg px-4 py-2 hover:bg-blue-700">Action</button>
</div>

// 迁移后（语义 Token，主题切换自动生效）
<div class="bg-surface border border-border rounded-xl p-5" style="box-shadow: var(--shadow-card)">
  <h3 class="text-text-primary font-semibold">Title</h3>
  <p class="text-text-secondary text-sm">Description</p>
  <button class="bg-accent text-white rounded-lg px-4 py-2 hover:bg-accent-hover">Action</button>
</div>
```

#### A.6.5 功能完整性总览

按 PLAN_v5.0 的 16 个模块评估当前完成度：

| 模块 | 完成度 | 缺口 |
|---|---|---|
| **架构重构 v4.0** | ████░░░░ 40% | core/ 骨架已有，Repository/Service/EventBus/ConfigService/Policy/目录迁移/CMS Engine 均未做 |
| **M5 SLA 看板** | ███░░░░░ 35% | 纯函数+迁移+cron 已完成，6 个路由端点+7 个前端组件+自动分派未做 |
| **M1 智能询价表单** | ██░░░░░░ 20% | 基础表单已有，多步骤/拖拽上传/MOQ/目标价/交期等字段未做 |
| **M2 产品对比/购物篮** | ███░░░░░ 30% | 前端组件骨架已有（ProductCompare/BasketIcon），后端 API 未做 |
| **M3 多入口悬浮按钮** | █░░░░░░░ 10% | WhatsAppButton 已有，ContactFAB 聚合组件未做 |
| **M4 Exit-intent** | ░░░░░░░░ 0% | 完全未做 |
| **M6 客户门户增强** | ███░░░░░ 30% | 基础登录+询盘列表已有，详情/消息/附件下载未做 |
| **M7 报价单系统** | ░░░░░░░░ 0% | 完全未做 |
| **M8 CRM-Lite** | ░░░░░░░░ 0% | 完全未做 |
| **M9 EDM** | ░░░░░░░░ 0% | 完全未做 |
| **M10 业务分析** | ░░░░░░░░ 0% | 完全未做 |
| **M11 A/B 实验** | ░░░░░░░░ 0% | 完全未做 |
| **M12 特性开关** | ░░░░░░░░ 0% | 完全未做 |
| **M13 可观测性** | █░░░░░░░ 10% | logger 骨架已有，metrics/tracer 未做 |
| **M14 设计系统** | ██░░░░░░ 20% | tech-card/tech-btn 工具类已有，通用组件库+Token 层未做 |
| **M15 测试加固** | ██░░░░░░ 20% | 3 个单测文件，覆盖率远低于 60% |
| **M16 文档** | █░░░░░░░ 10% | 3 篇规划文档，无架构/开发文档 |

**总体完成度：约 15-18%**（v3.6.1 基线 + M5 部分）

---

## Part B · 架构重构 v4.0（9 阶段 + Design Token 层）

### B.0 阶段 0 · 基础设施铺垫（1-2 天）✅ 部分完成

**已完成：**
- [x] `tsconfig.json` path alias：`@core/*`, `@features/*`, `@ui/*`
- [x] `src/core/` 骨架：`errors.ts`, `logger.ts`, `http.ts`
- [x] Vitest 已引入（`vitest.config.ts`）
- [x] 示例单测：`markdown.test.ts`, `inquiry-sla.test.ts`, `errors.test.ts`

**待完成：**
- [ ] 清理 `workers/` 目录（当前只有 `consumer/`，已是最简）
- [ ] 确认 `wrangler.toml` 中 consumer 路径正确

### B.1 阶段 1 · 数据访问下沉（3-5 天）

**目标：** 每个 `*-routes.ts` 抽出对应的 Repository，路由不再直接写 SQL。

**具体任务：**

#### 1.1 创建 Repository 基类
```
src/core/db/
├── repository.ts      # 抽象基类：findById, paginate, 参数化查询
├── types.ts           # PaginateOpts, QueryBuilder
└── index.ts
```

```ts
// src/core/db/repository.ts
export abstract class Repository<T> {
  constructor(protected db: D1Database) {}
  protected abstract table: string;
  protected abstract mapRow(row: Record<string, unknown>): T;

  async findById(id: number | string): Promise<T | null> {
    const row = await this.db.prepare(
      `SELECT * FROM ${this.table} WHERE id = ?`
    ).bind(id).first();
    return row ? this.mapRow(row as Record<string, unknown>) : null;
  }

  async paginate(opts: PaginateOpts): Promise<Page<T>> { ... }
  async count(where?: string, params?: unknown[]): Promise<number> { ... }
}
```

#### 1.2 为每个领域创建 Repository（仍在 `src/lib/`）

| 文件 | 对应路由 | 表 |
|---|---|---|
| `src/lib/inquiry-repository.ts` | `inquiry-routes.ts` | inquiries, inquiry_items, inquiry_notes, inquiry_attachments, inquiry_assignments |
| `src/lib/cms-repository.ts` | `cms-routes.ts` | cms_products, cms_news, cms_faq |
| `src/lib/comment-repository.ts` | `comment-routes.ts` | comments |
| `src/lib/user-repository.ts` | `user-routes.ts` | user |
| `src/lib/settings-repository.ts` | `settings.ts` | site_settings |
| `src/lib/translation-repository.ts` | `translation-routes.ts` | translations |
| `src/lib/notification-repository.ts` | `notification-routes.ts` | notification_configs |
| `src/lib/api-config-repository.ts` | `api-config-routes.ts` | api_configs |
| `src/lib/webhook-repository.ts` | `webhook-routes.ts` | webhook_configs |
| `src/lib/seo-repository.ts` | `seo-routes.ts` | seo_keywords, seo_page_performance |
| `src/lib/audit-repository.ts` | `audit.ts` | admin_audit_log |

#### 1.3 路由替换
每个路由文件中的 `db.prepare(...)` 替换为 `repo.xxx()` 调用。

**验收标准：**
- [ ] 所有 Repository 100% 参数化查询
- [ ] 每个 Repository 有 ≥ 3 个单元测试
- [ ] 路由文件行数减少 30-50%

### B.2 阶段 2 · 服务层抽出（3-5 天）

**目标：** 每个 `*-routes.ts` 拆分出 `<feature>-service.ts`，路由只剩参数解析→调 service→序列化。

**具体任务：**

#### 2.1 创建 Service 层

| 文件 | 职责 |
|---|---|
| `src/lib/inquiry-service.ts` | 询盘提交流程、状态机、SLA 计算编排、自动分派 |
| `src/lib/cms-service.ts` | CMS CRUD 编排、slug 生成、版本保存、审计触发 |
| `src/lib/comment-service.ts` | 评论提交、审核流程 |
| `src/lib/user-service.ts` | 用户 CRUD、角色变更 |
| `src/lib/settings-service.ts` | 设置读写、KV 失效 |
| `src/lib/ai-service.ts` | AI 文章生成编排、质量检查、图片生成 |
| `src/lib/seo-service.ts` | GSC 同步编排、关键词分析 |

#### 2.2 引入 AppError 体系
在 Hono 全局错误中间件中映射 `AppError` → HTTP 响应：

```ts
// src/core/http.ts 扩展
app.onError((err, c) => {
  if (err instanceof AppError) {
    return c.json(err.toJSON(), err.status);
  }
  logger.error('unhandled', { error: String(err) });
  return c.json({ error: 'INTERNAL', message: 'Internal server error' }, 500);
});
```

**验收标准：**
- [ ] 任意 Hono 路由文件 < 200 行
- [ ] 路由中无直接 SQL
- [ ] 路由中无业务规则判断
- [ ] 全局错误中间件生效

### B.3 阶段 3 · 事件总线 + 横切关注点（2-3 天）

**目标：** 审计写入、邮件入队、Webhook 通知改为事件订阅触发。

**具体任务：**

#### 3.1 建立事件总线
```
src/core/events/
├── bus.ts             # 同步事件总线（Workers 友好）
├── types.ts           # 事件类型定义
└── index.ts
```

```ts
// src/core/events/bus.ts
type Handler = (event: DomainEvent) => void | Promise<void>;

class EventBus {
  private handlers = new Map<string, Handler[]>();

  on(event: string, handler: Handler): void { ... }
  async emit(event: DomainEvent): Promise<void> { ... }
}

export const bus = new EventBus();
```

#### 3.2 定义核心事件

```ts
// src/core/events/types.ts
type DomainEvent =
  | { type: 'inquiry.created'; inquiryId: number; customerEmail: string; customerName: string }
  | { type: 'inquiry.status_changed'; inquiryId: number; from: string; to: string }
  | { type: 'inquiry.assigned'; inquiryId: number; assignedTo: string }
  | { type: 'inquiry.sla_breached'; inquiryId: number; overdueMinutes: number }
  | { type: 'comment.created'; commentId: number; postSlug: string }
  | { type: 'cms.published'; collection: string; slug: string }
  | { type: 'user.created'; userId: string; email: string }
  | { type: 'settings.updated'; keys: string[] };
```

#### 3.3 订阅注册
```
src/core/bootstrap.ts    # 应用启动时集中注册所有订阅
```

```ts
// src/core/bootstrap.ts
import { bus } from './events/bus';
import { writeAudit } from './audit';

export function bootstrap(env: Env) {
  // 审计订阅
  bus.on('inquiry.created', (e) => writeAudit(env.DB, { ... }));
  bus.on('inquiry.status_changed', (e) => writeAudit(env.DB, { ... }));
  bus.on('cms.published', (e) => writeAudit(env.DB, { ... }));

  // 通知订阅
  bus.on('inquiry.created', (e) => env.NOTIFY_QUEUE.send({ event: 'inquiry.created', ...e }));
  bus.on('inquiry.sla_breached', (e) => env.NOTIFY_QUEUE.send({ event: 'inquiry.sla_breached', ...e }));

  // 邮件订阅
  bus.on('inquiry.created', (e) => env.EMAIL_QUEUE.send({ type: 'inquiry-confirm', ...e }));
}
```

**验收标准：**
- [ ] 路由/Service 不再直接调用 `writeAuditAsync()`
- [ ] 路由/Service 不再直接调用 `EMAIL_QUEUE.send()` / `NOTIFY_QUEUE.send()`
- [ ] 新增通知渠道只需加一个订阅者
- [ ] 单测覆盖：发布事件 → 订阅者被调用

### B.4 阶段 4 · ConfigService 统一（2-3 天）

**目标：** 全站设置读写统一走 `ConfigService`，消除 D1/KV/JSON 三源散落。

**具体任务：**

#### 4.1 实现 ConfigService
```
src/core/config/
├── service.ts         # ConfigService 类
├── types.ts           # SettingKey 枚举
└── index.ts
```

```ts
// src/core/config/service.ts
class ConfigService {
  constructor(private db: D1Database, private kv: KVNamespace) {}

  async get<T>(key: string): Promise<T | null> {
    // 1. 尝试 KV
    const cached = await this.kv.get(`config:${key}`);
    if (cached) return JSON.parse(cached) as T;
    // 2. 回退 D1
    const row = await this.db.prepare(
      'SELECT value FROM site_settings WHERE key = ?'
    ).bind(key).first<{ value: string }>();
    if (row?.value) {
      const parsed = JSON.parse(row.value) as T;
      await this.kv.put(`config:${key}`, row.value, { expirationTtl: 3600 });
      return parsed;
    }
    return null;
  }

  async set(key: string, value: unknown): Promise<void> {
    const json = JSON.stringify(value);
    await this.db.prepare(
      'INSERT OR REPLACE INTO site_settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)'
    ).bind(key, json).run();
    await this.kv.delete(`config:${key}`);
  }

  async getSettings(): Promise<SiteSettings> { ... }
  async updateSettings(patch: Partial<SiteSettings>): Promise<void> { ... }
}
```

#### 4.2 全站替换
- `settings.ts` 的 `readSettingsFromDb()` → `configService.getSettings()`
- `content.ts` 的 `getSettings()` → 构建期调用 `configService.exportSnapshot()`
- 所有路由中的 `db.prepare('SELECT value FROM site_settings...')` → `configService.get()`

**验收标准：**
- [ ] 全站无直接 `site_settings` 表查询
- [ ] KV 缓存自动失效
- [ ] 构建期导出走统一接口

### B.5 阶段 5 · 鉴权统一（2-3 天）

**目标：** 角色权限矩阵单一事实源，Astro middleware 与 Hono middleware 都调同一入口。

**具体任务：**

#### 5.1 建立 Policy 矩阵
```
src/core/auth/
├── policy.ts          # 权限矩阵
├── middleware.ts      # Hono 鉴权中间件（迁自 lib/middleware/）
└── index.ts
```

```ts
// src/core/auth/policy.ts
type Action = 'read' | 'create' | 'update' | 'delete';
type Resource = 'cms:products' | 'cms:news' | 'cms:faq' | 'inquiry' | 'comment' | 'user' | 'settings' | 'translation' | 'notification' | 'api_config' | 'webhook' | 'seo' | 'ai' | 'dashboard' | 'audit_log' | 'media';

const ROLE_HIERARCHY: Record<string, number> = {
  customer: 0,
  operator: 1,
  product: 2,
  admin: 3,
};

const POLICY: Record<Resource, Record<Action, number>> = {
  'cms:products':  { read: 0, create: 3, update: 3, delete: 3 },
  'cms:news':      { read: 0, create: 3, update: 3, delete: 3 },
  'cms:faq':       { read: 0, create: 3, update: 3, delete: 3 },
  'inquiry':       { read: 0, create: 0, update: 1, delete: 3 },
  'comment':       { read: 0, create: 0, update: 1, delete: 3 },
  'user':          { read: 3, create: 3, update: 3, delete: 3 },
  'settings':      { read: 3, create: 3, update: 3, delete: 3 },
  'translation':   { read: 3, create: 3, update: 3, delete: 3 },
  'notification':  { read: 3, create: 3, update: 3, delete: 3 },
  'api_config':    { read: 3, create: 3, update: 3, delete: 3 },
  'webhook':       { read: 3, create: 3, update: 3, delete: 3 },
  'seo':           { read: 3, create: 3, update: 3, delete: 3 },
  'ai':            { read: 3, create: 3, update: 3, delete: 3 },
  'dashboard':     { read: 3, create: 3, update: 3, delete: 3 },
  'audit_log':     { read: 3, create: 3, update: 3, delete: 3 },
  'media':         { read: 3, create: 3, update: 3, delete: 3 },
};

export function can(user: { role: string }, action: Action, resource: Resource): boolean {
  const requiredRole = POLICY[resource]?.[action] ?? 3;
  return (ROLE_HIERARCHY[user.role] ?? 0) >= requiredRole;
}
```

#### 5.2 统一中间件
- `requireAdmin()` → 内部调 `can(user, 'read', 'dashboard')`
- `requireAuth()` → 仅验证会话存在
- Astro middleware → 仅做页面级会话注入+重定向

**验收标准：**
- [ ] 删除 `requireAdmin.ts` 中的硬编码 `role !== 'admin'`
- [ ] 新增角色只需改 `ROLE_HIERARCHY` + `POLICY`
- [ ] Astro middleware 与 Hono middleware 无重复鉴权逻辑

### B.6 阶段 6 · 目录迁移到 features/ + Design Token 层建立（4-6 天）

**目标：** 所有代码从 `src/lib/` 迁入 `src/features/<domain>/` 或 `src/core/`，同时建立语义化 Design Token 层，组件迁移时顺带替换硬编码颜色。

**具体任务：**

#### 6.0 Design Token 层建立（与目录迁移同步进行）

> **优先级：高。** 趁组件迁移的机会，将 1047 处硬编码 Tailwind 颜色替换为语义化 CSS 变量。边际成本极低，避免后续二次返工。

**6.0.1 创建 Token 文件**

```
src/ui/styles/
├── tokens.css              # 语义化 CSS 变量定义
├── themes/
│   ├── default.css         # 默认蓝色主题
│   ├── dark.css            # 暗色主题
│   ├── industrial.css      # 工业风主题
│   ├── emerald.css         # 翡翠绿主题
│   ├── rose.css            # 玫瑰红主题
│   ├── amber.css           # 琥珀色主题
│   ├── cyan.css            # 青色主题
│   └── violet.css          # 紫罗兰主题
└── utilities.css           # 语义化工具类（替代 tech-card/tech-btn）
```

**6.0.2 在 Tailwind v4 中注册 Token**

```css
/* global.css 追加 */
@theme {
  --color-surface: var(--color-surface);
  --color-surface-secondary: var(--color-surface-secondary);
  --color-text-primary: var(--color-text-primary);
  --color-text-secondary: var(--color-text-secondary);
  --color-text-muted: var(--color-text-muted);
  --color-border: var(--color-border);
  --color-border-light: var(--color-border-light);
  --color-accent: var(--color-accent);
  --color-accent-hover: var(--color-accent-hover);
  --color-accent-light: var(--color-accent-light);
  --color-success: var(--color-success);
  --color-warning: var(--color-warning);
  --color-danger: var(--color-danger);
}
```

**6.0.3 组件迁移时替换颜色引用**

迁移映射表（硬编码 → Token）：

| 硬编码 | Token 替换 |
|---|---|
| `bg-white` | `bg-surface` |
| `bg-gray-50` | `bg-surface-secondary` |
| `text-gray-900` | `text-text-primary` |
| `text-gray-700` | `text-text-primary` |
| `text-gray-500` / `text-gray-600` | `text-text-secondary` |
| `text-gray-400` | `text-text-muted` |
| `border-gray-100` / `border-gray-200` | `border-border` |
| `text-blue-600` / `bg-blue-600` | `text-accent` / `bg-accent` |
| `hover:bg-blue-700` | `hover:bg-accent-hover` |
| `bg-blue-50` | `bg-accent-light` |
| `text-green-600` / `bg-green-*` | `text-success` / `bg-success` |
| `text-red-600` / `bg-red-*` | `text-danger` / `bg-danger` |
| `text-amber-600` / `bg-amber-*` | `text-warning` / `bg-warning` |
| `shadow-sm` | `style="box-shadow: var(--shadow-card)"` |
| `rounded-lg` / `rounded-xl` | 保留（圆角通常不需要主题化） |

**6.0.4 统一前后台 Token**

将后台 `--admin-*` 变量也桥接到语义 Token：

```css
/* AdminLayout.astro 中追加 */
.admin-theme-default {
  --color-surface: var(--admin-surface);
  --color-text-primary: var(--admin-text);
  --color-text-secondary: var(--admin-text-muted);
  --color-border: var(--admin-border);
  --color-accent: var(--admin-sidebar-active);
}
```

**迁移映射：**

| 源路径 | 目标路径 |
|---|---|
| `src/lib/cms-routes.ts` | `src/features/cms/routes.ts` |
| `src/lib/cms-schemas.ts` | `src/features/cms/schemas.ts` |
| `src/lib/cms-repository.ts` | `src/features/cms/repository.ts` |
| `src/lib/cms-service.ts` | `src/features/cms/service.ts` |
| `src/lib/inquiry-routes.ts` | `src/features/inquiry/routes.ts` |
| `src/lib/inquiry-schemas.ts` | `src/features/inquiry/schemas.ts` |
| `src/lib/inquiry-repository.ts` | `src/features/inquiry/repository.ts` |
| `src/lib/inquiry-service.ts` | `src/features/inquiry/service.ts` |
| `src/lib/inquiry-sla.ts` | `src/features/inquiry/sla.ts` |
| `src/lib/comment-routes.ts` | `src/features/comment/routes.ts` |
| `src/lib/comment-schemas.ts` | `src/features/comment/schemas.ts` |
| `src/lib/comment-repository.ts` | `src/features/comment/repository.ts` |
| `src/lib/comment-service.ts` | `src/features/comment/service.ts` |
| `src/lib/account-routes.ts` | `src/features/account/routes.ts` |
| `src/lib/auth.ts` | `src/core/auth/better-auth.ts` |
| `src/lib/user-routes.ts` | `src/features/user/routes.ts` |
| `src/lib/user-repository.ts` | `src/features/user/repository.ts` |
| `src/lib/user-service.ts` | `src/features/user/service.ts` |
| `src/lib/ai-routes.ts` | `src/features/ai/routes.ts` |
| `src/lib/seo-agent.ts` | `src/features/ai/seo-agent.ts` |
| `src/lib/image-generator.ts` | `src/features/ai/image-generator.ts` |
| `src/lib/seo-routes.ts` | `src/features/seo/routes.ts` |
| `src/lib/gsc-routes.ts` | `src/features/seo/gsc-routes.ts` |
| `src/lib/notification-routes.ts` | `src/features/notification/routes.ts` |
| `src/lib/api-config-routes.ts` | `src/features/api-config/routes.ts` |
| `src/lib/translation-routes.ts` | `src/features/translation/routes.ts` |
| `src/lib/webhook-routes.ts` | `src/features/webhook/routes.ts` |
| `src/lib/revision-routes.ts` | `src/features/cms/revision-routes.ts` |
| `src/lib/dashboard-routes.ts` | `src/features/dashboard/routes.ts` |
| `src/lib/settings.ts` | `src/core/config/settings.ts` |
| `src/lib/audit.ts` | `src/core/audit/index.ts` |
| `src/lib/security.ts` | `src/core/security/index.ts` |
| `src/lib/domain-guard.ts` | `src/core/http/domain-guard.ts` |
| `src/lib/markdown.ts` | `src/core/markdown/index.ts` |
| `src/lib/sanitize.ts` | `src/core/sanitize/index.ts` |
| `src/lib/countries.ts` | `src/core/i18n/countries.ts` |
| `src/lib/content.ts` | `src/core/content/loader.ts` |
| `src/lib/translations.ts` | `src/core/i18n/loader.ts` |
| `src/lib/hono.ts` | `src/core/http/app.ts` |
| `src/lib/middleware/requireAdmin.ts` | `src/core/auth/middleware.ts` |
| `src/lib/middleware/requireAuth.ts` | `src/core/auth/middleware.ts` |
| `src/components/admin/*` | `src/ui/admin/*` (通用) 或 `src/features/<x>/admin/*` (领域) |
| `src/components/public/*` | `src/ui/public/*` |

**验收标准：**
- [ ] `src/lib/` 目录不再存在
- [ ] 所有 import 使用 `@core/*`, `@features/*`, `@ui/*` alias
- [ ] `tsc --noEmit` 零错误
- [ ] 所有现有 Playwright E2E 通过
- [ ] `src/ui/styles/tokens.css` 已创建，8 套主题文件齐全
- [ ] 34 个组件中 1047 处硬编码颜色已替换为语义 Token
- [ ] 前后台 Token 体系已统一桥接
- [ ] 切换 `data-theme` 属性后，公共页面颜色正确变化

### B.7 阶段 7 · CMS Engine 泛化（3-4 天）

**目标：** 新增内容类型只需一个声明文件，自动获得 CRUD/列表/详情/导出。

**具体任务：**

#### 7.1 抽取字段描述符基类
```
src/core/validation/
├── field-descriptor.ts   # FieldDescriptor 基类
├── collection.ts         # CollectionDefinition
└── index.ts
```

#### 7.2 实现 Collection Registry
```ts
// src/features/cms/engine.ts
interface CollectionDefinition {
  name: string;
  table: string;
  fields: FieldDescriptor[];
  publishable: boolean;
  versioned: boolean;
  exportTo?: string;
}

const registry = new Map<string, CollectionDefinition>();

export function registerCollection(def: CollectionDefinition): void {
  registry.set(def.name, def);
}

export function getCollection(name: string): CollectionDefinition | undefined {
  return registry.get(name);
}

export function getCollections(): CollectionDefinition[] {
  return Array.from(registry.values());
}
```

#### 7.3 迁移现有集合到声明式
```ts
// src/features/cms/collections/products.ts
registerCollection({
  name: 'products',
  table: 'cms_products',
  fields: [
    { name: 'title', type: 'text', required: true },
    { name: 'description', type: 'textarea' },
    { name: 'image', type: 'image' },
    { name: 'featured', type: 'boolean' },
    { name: 'publishedAt', type: 'datetime' },
    { name: 'tags', type: 'tags' },
    { name: 'specs', type: 'specs' },
    { name: 'galleryImages', type: 'image[]' },
    { name: 'documents', type: 'file[]' },
  ],
  publishable: true,
  versioned: true,
  exportTo: 'content-export.json:products',
});
```

#### 7.4 引擎驱动的 CRUD 路由
路由不再硬编码 `products/news/faq` 三路分支，改为遍历 registry。

**验收标准：**
- [ ] 新增 `certifications` 集合 ≤ 30 行声明代码
- [ ] 新增 `cases` 集合 ≤ 30 行声明代码
- [ ] 导出脚本遍历 registry

### B.8 阶段 8 · 测试加固（持续）

**目标：** Vitest 覆盖 ≥ 60%，Playwright 关键路径覆盖。

**具体任务：**

| 测试类型 | 工具 | 目标 |
|---|---|---|
| Repository 单测 | Vitest + better-sqlite3 | 每个 Repository ≥ 5 用例 |
| Service 单测 | Vitest + mock | 每个 Service ≥ 5 用例 |
| 纯函数单测 | Vitest | markdown, sla, countries, sanitize |
| Hono 集成测试 | Vitest + miniflare | 关键路由 10 条 |
| E2E | Playwright | 询盘提交、登录、CMS 发布、评论审核、报价创建、SLA 看板 |

### B.9 阶段 9 · 文档（1-2 天）

- [ ] `docs/architecture.md`
- [ ] `docs/adding-a-feature.md`
- [ ] `docs/adding-a-cms-collection.md`
- [ ] `docs/adr/001-event-bus.md`
- [ ] `docs/adr/002-repository-pattern.md`
- [ ] `docs/adr/003-policy-matrix.md`
- [ ] `docs/adr/004-config-service.md`
- [ ] `docs/adr/005-cms-engine.md`

---

## Part C · 产品演进 v5.0

### C.1 新增 core/ 内核模块

#### C.1.1 可观测性 `src/core/observability/`

```
src/core/observability/
├── logger.ts          # 增强 logger（trace_id 传播）
├── metrics.ts         # 业务指标埋点（KV 计数器 + 定时聚合到 D1）
├── tracer.ts          # 请求级 trace id
└── index.ts
```

**实现要点：**
- `metrics.increment('inquiry.submitted', { country: 'US' })` → KV 原子递增
- 每 30 分钟 cron 聚合 KV 计数器 → D1 `metric_event` 表
- trace_id 从请求头 `x-trace-id` 读取或生成 UUID，注入 logger

#### C.1.2 特性开关 `src/core/feature-flags/`

```
src/core/feature-flags/
├── client.ts          # 边缘读取（KV 缓存）
├── evaluator.ts       # boolean / percentage / multivariate
├── admin-api.ts       # 后台 CRUD
└── index.ts
```

**实现要点：**
- Flag 存 D1 `feature_flag` 表，KV 缓存 60s
- 支持 boolean（开/关）、percentage（灰度%）、multivariate（多变量）
- 前端 `<Feature flag="new-inquiry-form">` 组件

#### C.1.3 定时任务注册 `src/core/scheduler/`

```
src/core/scheduler/
├── registry.ts        # 所有 cron 声明
├── handlers/
│   ├── sla-check.ts       # 每 5 分钟 SLA 巡检
│   ├── daily-digest.ts    # 每日 09:07 KPI 日报
│   ├── gsc-sync.ts        # GSC 数据同步
│   ├── edm-tick.ts        # EDM 自动化触发器
│   └── metric-rollup.ts   # KV → D1 指标聚合
└── index.ts
```

#### C.1.4 A/B 实验 `src/core/ab-testing/`

```
src/core/ab-testing/
├── assignment.ts      # 用户分组（cookie/userId 哈希）
├── tracker.ts         # 实验事件埋点
└── index.ts
```

#### C.1.5 i18n 运行时 `src/core/i18n-runtime/`

```
src/core/i18n-runtime/
├── currency.ts        # USD/EUR/CNY/JPY 转换+显示
├── units.ts           # kg/lb, cm/in, °C/°F
├── incoterms.ts       # FOB/CIF/DDP/EXW 选择器
└── index.ts
```

### C.2 新增 features/ 领域模块

#### C.2.1 CRM-Lite `src/features/crm/`

```
src/features/crm/
├── routes.ts
├── service.ts             # 客户档案 CRUD、时间线聚合、任务管理
├── repository.ts          # crm_customer_profile, crm_activity, crm_task
├── schemas.ts
├── lead-scoring.ts        # 规则引擎：行为分 + 公司分 → 0-100
├── timeline.ts            # 活动时间线聚合（inquiry + quote + email + view）
├── tasks.ts               # 跟进任务 CRUD
└── admin/
    ├── CustomerList.tsx
    ├── CustomerDetail.tsx
    ├── CustomerTimeline.tsx
    ├── LeadScoreCard.tsx
    └── TaskBoard.tsx
```

**数据模型新增（5 张表）：**
- `crm_customer_profile` — 客户公司档案
- `crm_tag` / `crm_customer_tag` — 标签多对多
- `crm_lead_score` — 线索评分每日快照
- `crm_activity` — 活动时间线
- `crm_task` — 跟进任务

#### C.2.2 报价单系统 `src/features/quote/`

```
src/features/quote/
├── routes.ts
├── service.ts             # 报价 CRUD、状态机、版本管理
├── repository.ts          # quote, quote_item, quote_revision
├── schemas.ts
├── pdf.ts                 # PDF 渲染（jspdf）
├── events.ts              # quote.created/sent/viewed/confirmed/rejected
└── admin/
    ├── QuoteEditor.tsx
    ├── QuoteList.tsx
    └── QuotePreview.tsx
```

**数据模型新增（3 张表）：**
- `quote` — 报价主表（状态机：draft→sent→viewed→confirmed/rejected→ordered）
- `quote_item` — 报价行项目
- `quote_revision` — 报价版本历史

**状态机：**
```
draft → sent → viewed → confirmed → ordered
                 ↘ rejected → (可重新 draft)
```

#### C.2.3 EDM 邮件营销 `src/features/edm/`

```
src/features/edm/
├── routes.ts
├── service.ts
├── repository.ts          # email_template, email_campaign, email_send_log
├── schemas.ts
├── templates/             # 邮件模板
├── automations/
│   ├── inquiry-followup.ts    # 询盘 24h 未回复 → 自动发
│   ├── quote-followup.ts      # 报价 3 天未确认 → 自动发
│   ├── reactivation.ts        # 30 天未联系 → 销售提醒
│   └── new-product.ts         # 新产品发布 → 群发订阅
├── compliance.ts          # 退订 / SPF / DKIM 校验
└── admin/
    ├── EmailTemplateEditor.tsx
    ├── CampaignList.tsx
    └── SendLogList.tsx
```

**数据模型新增（4 张表）：**
- `email_template` — 邮件模板
- `email_campaign` — 营销活动
- `email_send_log` — 发送日志（状态追踪）
- `email_subscription` — 订阅/退订管理

#### C.2.4 业务分析 `src/features/analytics/`

```
src/features/analytics/
├── routes.ts
├── funnel.ts             # 漏斗计算（访问→提交→报价→确认）
├── product-heat.ts       # 产品热度排行
└── admin/
    ├── FunnelChart.tsx
    ├── ProductHeatMap.tsx
    └── SalesLeaderboard.tsx
```

#### C.2.5 即时联系 `src/features/livechat/`

```
src/features/livechat/
├── widget.tsx            # WhatsApp / Email / LiveChat 悬浮按钮
├── routes.ts
└── providers/
    ├── whatsapp.ts       # WhatsApp Cloud API
    └── tawkto.ts         # Tawk.to 免费版
```

### C.3 设计系统（分两期实施）

#### 第一期 · Design Token 层（Week 1-4，架构重构阶段同步进行）✅ 已前置

> **决策理由：** 组件迁移时顺手替换 1047 处硬编码颜色，边际成本极低。避免后续二次返工。

**产出物：**

```
src/ui/styles/
├── tokens.css              # 语义化 CSS 变量（--color-surface, --color-text, ...）
├── themes/
│   ├── default.css         # 默认蓝色主题
│   ├── dark.css            # 暗色主题
│   ├── industrial.css      # 工业风主题
│   ├── emerald.css         # 翡翠绿主题
│   ├── rose.css            # 玫瑰红主题
│   ├── amber.css           # 琥珀色主题
│   ├── cyan.css            # 青色主题
│   └── violet.css          # 紫罗兰主题
└── utilities.css           # 语义化工具类
```

详见 [Part B.6 阶段 6 · 6.0 Design Token 层建立](#b6-阶段-6--目录迁移到-features--design-token-层建立46-天)。

#### 第二期 · 主题平台 + 通用组件库（Week 21-22）

**目标：** 在 Token 层基础上建设完整的主题平台和通用 UI 组件库。

**产出物：**

```
src/ui/
├── admin/
│   ├── DataTable.tsx         # 通用表格（排序/分页/选择）
│   ├── FormBuilder.tsx       # 基于 schema 的动态表单
│   ├── Modal.tsx             # 通用模态框
│   ├── Stepper.tsx           # 多步骤向导
│   ├── FilterBar.tsx         # 筛选栏
│   ├── EmptyState.tsx        # 空状态
│   ├── KpiCard.tsx           # KPI 卡片
│   ├── FunnelChart.tsx       # 漏斗图
│   ├── Timeline.tsx          # 时间线
│   ├── StatusBadge.tsx       # 状态徽章
│   ├── SlaBadge.tsx          # SLA 红黄绿灯
│   ├── AssigneePicker.tsx    # 分派下拉
│   └── KanbanBoard.tsx       # 看板通用组件
├── public/
│   └── ... (现有组件)
├── layouts/
│   └── ... (现有布局)
├── styles/
│   ├── tokens.css            # 语义化 CSS 变量（第一期已建）
│   ├── themes/               # 8 套主题文件（第一期已建）
│   └── utilities.css         # 语义化工具类（第一期已建）
└── appearance/               # 第二期新增：品牌定制面板
    ├── BrandEditor.tsx       # 可视化品牌色调整
    ├── ThemeMarket.tsx       # 主题市场（预设 10+ 套）
    ├── TypographyPanel.tsx   # 字体配置
    └── PreviewFrame.tsx      # 实时预览
```

**第二期新增能力：**
- 品牌定制面板 — 后台 `/admin/appearance` 页面，可视化调整品牌色/圆角/字体
- 主题市场 — 预设 10+ 套主题，一键切换
- 客户端主题 — 前台用户可切换 light/dark
- 白标模式 — 不同域名绑定不同主题（多租户场景）
- 12 个通用 UI 组件（基于 Token 体系）

---

## Part D · M5 询盘看板+SLA

> 详细实现规格。基线代码已部分完成（inquiry-sla.ts 纯函数 + 0009 迁移 + cron）。

### D.1 当前完成状态

| 组件 | 状态 | 文件 |
|---|---|---|
| SLA 纯函数 | ✅ 完成 | `src/lib/inquiry-sla.ts` (computeSlaDueAt, computeSlaStatus, readSlaConfig, recomputeSla) |
| 数据库迁移 | ✅ 完成 | `migrations/0009_inquiry_sla.sql` |
| SLA cron | ✅ 完成 | `workers/consumer/src/index.ts` (scheduled handler) |
| 通知消费者 | ✅ 完成 | `workers/consumer/src/notification.ts` (InquirySlaBreachedPayload) |
| 路由增强 | ❌ 待做 | `inquiry-routes.ts` 需加 kanban/assign/sla-config 端点 |
| 前端看板 | ❌ 待做 | `InquiryKanban.tsx` 等 6 个新组件 |
| 自动分派 | ❌ 待做 | `pickAssignee()` + 规则引擎 |
| SLA 配置页 | ❌ 待做 | `/admin/inquiries/sla-config` |

### D.2 待实现：路由增强

#### D.2.1 增强 GET `/api/admin/inquiries`

**新增 query 参数：**
- `assignedTo`: `me` | `unassigned` | `<userId>`
- `slaStatus`: `green` | `yellow` | `red`
- `view`: `list` | `kanban`

**响应新增字段：**
```ts
{
  // ...existing fields
  assignedTo: string | null;
  assignedToName: string | null;
  respondedAt: string | null;
  lastActivityAt: string | null;
  slaStatus: 'green' | 'yellow' | 'red' | null;
  slaDueAt: string | null;
  slaRemainingMinutes: number | null;
}
```

#### D.2.2 新增 GET `/api/admin/inquiries/kanban`

按列分组返回：
```ts
{
  columns: {
    new:        { entries: Entry[]; total: number };
    processing: { entries: Entry[]; total: number };
    quoted:     { entries: Entry[]; total: number };
    closed:     { entries: Entry[]; total: number };
  };
  meta: {
    counts: { new: number; processing: number; quoted: number; closed: number };
    breachCount: number;
  };
}
```

#### D.2.3 新增 PATCH `/api/admin/inquiries/:id/assign`

```ts
// Body: { assignedTo: string | null; reason?: string }
// 逻辑：写 inquiries.assigned_to + inquiry_assignments 审计行 + admin_audit_log
```

#### D.2.4 新增 POST `/api/admin/inquiries/:id/auto-assign`

手动触发自动分派规则。

#### D.2.5 新增 GET/PUT `/api/admin/inquiries/sla/config`

读写 SLA 配置 + 路由规则 + 团队。

#### D.2.6 新增 POST `/api/admin/inquiries/sla/recompute`

手动触发全表 SLA 重算。

#### D.2.7 增强 PATCH `/api/admin/inquiries/:id/status`

状态变更时自动设置 `responded_at` + 重算 `sla_due_at` + `sla_status`。

### D.3 待实现：自动分派

```ts
// src/lib/inquiry-sla.ts 新增
export async function pickAssignee(
  inquiry: InquiryRow,
  rules: RoutingRule[],
  ctx: { db: D1Database; kv: KVNamespace; teams: Record<string, string[]> },
): Promise<{ userId: string; ruleName: string } | null> {
  for (const rule of rules) {
    if (!matchesWhen(inquiry, rule.when)) continue;
    if ('userId' in rule.assignTo) {
      return { userId: rule.assignTo.userId, ruleName: rule.name };
    }
    if ('teamRoundRobin' in rule.assignTo) {
      const members = ctx.teams[rule.assignTo.teamRoundRobin] ?? [];
      if (members.length === 0) continue;
      const ptrKey = `inq-rr-ptr:${rule.assignTo.teamRoundRobin}`;
      const prev = await ctx.kv.get(ptrKey);
      const prevIdx = prev ? parseInt(prev, 10) : -1;
      const nextIdx = (prevIdx + 1) % members.length;
      await ctx.kv.put(ptrKey, String(nextIdx));
      return { userId: members[nextIdx], ruleName: rule.name };
    }
  }
  return null;
}
```

### D.4 待实现：前端组件

| 组件 | 文件 | 功能 |
|---|---|---|
| `InquiryKanban` | `src/components/admin/InquiryKanban.tsx` | 四列看板，拖拽改状态 |
| `InquiryKanbanCard` | `src/components/admin/InquiryKanbanCard.tsx` | 卡片：SLA 灯+客户+产品+剩余时间+负责人 |
| `InquirySlaBadge` | `src/components/admin/InquirySlaBadge.tsx` | SLA 红黄绿灯 + 剩余/逾期时长 |
| `InquiryAssigneePicker` | `src/components/admin/InquiryAssigneePicker.tsx` | 分派下拉（popover） |
| `InquiryTimeline` | `src/components/admin/InquiryTimeline.tsx` | 详情页时间线 |
| `InquirySlaConfig` | `src/components/admin/InquirySlaConfig.tsx` | SLA 配置页（阈值+规则+团队） |
| `useInquirySla` | `src/components/admin/shared/useInquirySla.ts` | Hook：每分钟 tick 算 remaining |

### D.5 待实现：种子数据

```sql
-- scripts/seed/dev-sla.sql
INSERT OR REPLACE INTO site_settings (key, value) VALUES
  ('inquiry.sla_config', '{"new":{"hours":1,"yellow_pct":50},"processing":{"hours":24,"yellow_pct":50},"quoted":{"hours":72,"yellow_pct":50}}'),
  ('inquiry.routing_rules', '[{"name":"default","when":{},"assignTo":{"teamRoundRobin":"default-sales"}}]'),
  ('inquiry.teams', '{"default-sales":[],"oem-team":[]}'),
  ('inquiry.notify.slack_webhook', ''),
  ('inquiry.notify.breach_email', '');
```

---

## Part E · 数据模型全览

### E.1 现有表（v3.6.1，24 张）

详见 Part A.3。

### E.2 v5.0 新增表（11 张）

#### CRM 域（5 张）

```sql
-- 客户公司档案
CREATE TABLE crm_customer_profile (
  user_id TEXT PRIMARY KEY REFERENCES user(id),
  company_name TEXT,
  company_website TEXT,
  industry TEXT,
  country_code TEXT,
  company_size TEXT,
  lifecycle_stage TEXT DEFAULT 'lead',
  source TEXT,
  assigned_to TEXT REFERENCES user(id),
  notes TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 标签
CREATE TABLE crm_tag (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, color TEXT);
CREATE TABLE crm_customer_tag (customer_id TEXT, tag_id INTEGER, PRIMARY KEY(customer_id, tag_id));

-- 线索评分
CREATE TABLE crm_lead_score (
  customer_id TEXT, score INTEGER, behavior_score INTEGER, company_score INTEGER,
  computed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (customer_id, computed_at)
);

-- 活动时间线
CREATE TABLE crm_activity (
  id TEXT PRIMARY KEY, customer_id TEXT NOT NULL,
  type TEXT NOT NULL, payload TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_crm_activity_customer ON crm_activity(customer_id, created_at DESC);

-- 跟进任务
CREATE TABLE crm_task (
  id TEXT PRIMARY KEY, customer_id TEXT NOT NULL, assigned_to TEXT,
  title TEXT NOT NULL, description TEXT,
  due_at DATETIME, status TEXT DEFAULT 'pending',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

#### 报价单域（3 张）

```sql
CREATE TABLE quote (
  id TEXT PRIMARY KEY, inquiry_id TEXT, customer_id TEXT,
  number TEXT UNIQUE, status TEXT DEFAULT 'draft',
  currency TEXT DEFAULT 'USD', incoterms TEXT, payment_terms TEXT,
  subtotal INTEGER, tax INTEGER, total INTEGER,
  valid_until DATETIME,
  sent_at DATETIME, viewed_at DATETIME, confirmed_at DATETIME,
  pdf_r2_key TEXT,
  created_by TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE quote_item (
  id TEXT PRIMARY KEY, quote_id TEXT NOT NULL REFERENCES quote(id) ON DELETE CASCADE,
  product_id TEXT, product_snapshot TEXT,
  qty INTEGER DEFAULT 1, unit_price INTEGER, discount INTEGER DEFAULT 0, subtotal INTEGER,
  notes TEXT, sort_order INTEGER DEFAULT 0
);

CREATE TABLE quote_revision (
  id TEXT PRIMARY KEY, quote_id TEXT NOT NULL REFERENCES quote(id) ON DELETE CASCADE,
  revision_number INTEGER NOT NULL, snapshot TEXT NOT NULL,
  created_by TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

#### EDM 域（4 张）

```sql
CREATE TABLE email_template (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, subject TEXT NOT NULL,
  body_md TEXT NOT NULL, variables_schema TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE email_campaign (
  id TEXT PRIMARY KEY, template_id TEXT REFERENCES email_template(id),
  name TEXT NOT NULL, audience_filter TEXT, status TEXT DEFAULT 'draft',
  scheduled_at DATETIME, sent_at DATETIME,
  created_by TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE email_send_log (
  id TEXT PRIMARY KEY, campaign_id TEXT, customer_id TEXT,
  to_email TEXT NOT NULL, status TEXT DEFAULT 'queued',
  resend_id TEXT, sent_at DATETIME, opened_at DATETIME, clicked_at DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE email_subscription (
  customer_id TEXT, list_name TEXT,
  subscribed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  unsubscribed_at DATETIME, source TEXT,
  PRIMARY KEY (customer_id, list_name)
);
```

#### 实验 & 埋点（4 张）

```sql
CREATE TABLE feature_flag (
  key TEXT PRIMARY KEY, type TEXT NOT NULL DEFAULT 'boolean',
  value_json TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 0,
  description TEXT,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP, updated_by TEXT
);

CREATE TABLE ab_experiment (
  id TEXT PRIMARY KEY, name TEXT NOT NULL,
  status TEXT DEFAULT 'draft', variants_json TEXT NOT NULL,
  allocation_json TEXT NOT NULL, metric TEXT,
  start_at DATETIME, end_at DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE ab_assignment (
  experiment_id TEXT NOT NULL REFERENCES ab_experiment(id),
  subject_id TEXT NOT NULL, variant TEXT NOT NULL,
  assigned_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (experiment_id, subject_id)
);

CREATE TABLE metric_event (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL, payload TEXT,
  subject_id TEXT, session_id TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_metric_type_time ON metric_event(type, created_at DESC);
```

#### 杂项（2 张）

```sql
CREATE TABLE subscriber (
  email TEXT PRIMARY KEY, source TEXT, locale TEXT,
  ip_country TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE livechat_message (
  id TEXT PRIMARY KEY, session_id TEXT NOT NULL,
  sender_type TEXT NOT NULL, content TEXT NOT NULL,
  channel TEXT DEFAULT 'widget',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

### E.3 现有表 v5.0 增量字段

```sql
-- inquiries 表扩展（M1 智能询价表单）
ALTER TABLE inquiries ADD COLUMN moq TEXT;
ALTER TABLE inquiries ADD COLUMN target_price TEXT;
ALTER TABLE inquiries ADD COLUMN delivery_deadline TEXT;
ALTER TABLE inquiries ADD COLUMN destination_port TEXT;
ALTER TABLE inquiries ADD COLUMN application_industry TEXT;
ALTER TABLE inquiries ADD COLUMN oem_required INTEGER DEFAULT 0;
ALTER TABLE inquiries ADD COLUMN fob_required INTEGER DEFAULT 0;
ALTER TABLE inquiries ADD COLUMN cif_required INTEGER DEFAULT 0;
ALTER TABLE inquiries ADD COLUMN payment_terms TEXT;
ALTER TABLE inquiries ADD COLUMN company TEXT;
ALTER TABLE inquiries ADD COLUMN country TEXT;

-- cms_products 扩展
ALTER TABLE cms_products ADD COLUMN gallery_images TEXT DEFAULT '[]';
ALTER TABLE cms_products ADD COLUMN documents TEXT DEFAULT '[]';
```

---

## Part F · API 接口全览

### F.1 现有端点（v3.6.1，~60 个）

详见 Part A.4。

### F.2 v4.0 重构后端点（路径不变，内部重构）

所有端点路径保持不变。内部实现从 `src/lib/xxx-routes.ts` 迁移到 `src/features/xxx/routes.ts`。

### F.3 v5.0 新增端点

#### M5 SLA 看板（6 个新端点）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/admin/inquiries/kanban` | 看板视图数据 |
| PATCH | `/api/admin/inquiries/:id/assign` | 分派询盘 |
| POST | `/api/admin/inquiries/:id/auto-assign` | 触发自动分派 |
| GET | `/api/admin/inquiries/sla/config` | 读取 SLA 配置 |
| PUT | `/api/admin/inquiries/sla/config` | 更新 SLA 配置 |
| POST | `/api/admin/inquiries/sla/recompute` | 手动重算 SLA |

#### M7 报价单（8 个新端点）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/admin/quotes` | 报价列表 |
| POST | `/api/admin/quotes` | 创建报价 |
| GET | `/api/admin/quotes/:id` | 报价详情 |
| PATCH | `/api/admin/quotes/:id` | 更新报价 |
| POST | `/api/admin/quotes/:id/send` | 发送报价 |
| GET | `/api/admin/quotes/:id/pdf` | 下载 PDF |
| GET | `/api/account/quotes` | 客户查看报价 |
| PATCH | `/api/account/quotes/:id/respond` | 客户确认/拒绝 |

#### M8 CRM（6 个新端点）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/admin/crm/customers` | 客户列表 |
| GET | `/api/admin/crm/customers/:id` | 客户详情+时间线 |
| PATCH | `/api/admin/crm/customers/:id` | 更新客户档案 |
| GET | `/api/admin/crm/tasks` | 任务列表 |
| POST | `/api/admin/crm/tasks` | 创建任务 |
| PATCH | `/api/admin/crm/tasks/:id` | 更新任务状态 |

#### M9 EDM（6 个新端点）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/admin/edm/templates` | 模板列表 |
| POST | `/api/admin/edm/templates` | 创建模板 |
| GET | `/api/admin/edm/campaigns` | 活动列表 |
| POST | `/api/admin/edm/campaigns` | 创建活动 |
| POST | `/api/admin/edm/campaigns/:id/send` | 发送活动 |
| GET | `/api/admin/edm/logs` | 发送日志 |

#### M10 分析（3 个新端点）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/admin/analytics/funnel` | 漏斗数据 |
| GET | `/api/admin/analytics/products` | 产品热度 |
| GET | `/api/admin/analytics/sales` | 销售排行 |

#### M11 A/B 实验（4 个新端点）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/admin/experiments` | 实验列表 |
| POST | `/api/admin/experiments` | 创建实验 |
| GET | `/api/admin/experiments/:id/results` | 实验结果 |
| PATCH | `/api/admin/experiments/:id` | 更新实验状态 |

---

## Part G · 前端组件全览

### G.1 现有组件（v3.6.1，28 个）

详见 Part A.2 组件目录。

### G.2 v5.0 新增组件

#### M5 SLA 看板（7 个）

| 组件 | 路径 |
|---|---|
| `InquiryKanban` | `src/components/admin/InquiryKanban.tsx` |
| `InquiryKanbanCard` | `src/components/admin/InquiryKanbanCard.tsx` |
| `InquirySlaBadge` | `src/components/admin/InquirySlaBadge.tsx` |
| `InquiryAssigneePicker` | `src/components/admin/InquiryAssigneePicker.tsx` |
| `InquiryTimeline` | `src/components/admin/InquiryTimeline.tsx` |
| `InquirySlaConfig` | `src/components/admin/InquirySlaConfig.tsx` |
| `useInquirySla` | `src/components/admin/shared/useInquirySla.ts` |

#### M1 智能询价表单（2 个）

| 组件 | 路径 |
|---|---|
| `InquiryStepperForm` | `src/components/public/InquiryStepperForm.tsx` |
| `AttachmentUploader` | `src/components/public/AttachmentUploader.tsx` |

#### M2 产品对比/购物篮（2 个）

| 组件 | 路径 |
|---|---|
| `InquiryCart` | `src/components/public/InquiryCart.tsx` |
| `CompareDrawer` | `src/components/public/CompareDrawer.tsx` |

#### M3 多入口悬浮按钮（1 个）

| 组件 | 路径 |
|---|---|
| `ContactFAB` | `src/components/public/ContactFAB.tsx` |

#### M4 Exit-intent（1 个）

| 组件 | 路径 |
|---|---|
| `ExitIntentModal` | `src/components/public/ExitIntentModal.tsx` |

#### M7 报价单（3 个）

| 组件 | 路径 |
|---|---|
| `QuoteEditor` | `src/components/admin/QuoteEditor.tsx` |
| `QuoteList` | `src/components/admin/QuoteList.tsx` |
| `QuotePreview` | `src/components/admin/QuotePreview.tsx` |

#### M8 CRM（5 个）

| 组件 | 路径 |
|---|---|
| `CustomerList` | `src/components/admin/CustomerList.tsx` |
| `CustomerDetail` | `src/components/admin/CustomerDetail.tsx` |
| `CustomerTimeline` | `src/components/admin/CustomerTimeline.tsx` |
| `LeadScoreCard` | `src/components/admin/LeadScoreCard.tsx` |
| `TaskBoard` | `src/components/admin/TaskBoard.tsx` |

#### M9 EDM（3 个）

| 组件 | 路径 |
|---|---|
| `EmailTemplateEditor` | `src/components/admin/EmailTemplateEditor.tsx` |
| `CampaignList` | `src/components/admin/CampaignList.tsx` |
| `SendLogList` | `src/components/admin/SendLogList.tsx` |

#### M10 分析（3 个）

| 组件 | 路径 |
|---|---|
| `FunnelChart` | `src/components/admin/FunnelChart.tsx` |
| `ProductHeatMap` | `src/components/admin/ProductHeatMap.tsx` |
| `SalesLeaderboard` | `src/components/admin/SalesLeaderboard.tsx` |

#### 通用 UI 组件（12 个）+ 样式文件（10 个）

| 组件 | 路径 |
|---|---|
| `DataTable` | `src/ui/admin/DataTable.tsx` |
| `FormBuilder` | `src/ui/admin/FormBuilder.tsx` |
| `Modal` | `src/ui/admin/Modal.tsx` |
| `Stepper` | `src/ui/admin/Stepper.tsx` |
| `FilterBar` | `src/ui/admin/FilterBar.tsx` |
| `EmptyState` | `src/ui/admin/EmptyState.tsx` |
| `KpiCard` | `src/ui/admin/KpiCard.tsx` |
| `StatusBadge` | `src/ui/admin/StatusBadge.tsx` |
| `KanbanBoard` | `src/ui/admin/KanbanBoard.tsx` |
| `Timeline` | `src/ui/admin/Timeline.tsx` |
| `AssigneePicker` | `src/ui/admin/AssigneePicker.tsx` |
| `SlaBadge` | `src/ui/admin/SlaBadge.tsx` |

#### 主题样式文件（10 个，Week 1-4 建立）

| 文件 | 路径 | 说明 |
|---|---|---|
| `tokens.css` | `src/ui/styles/tokens.css` | 语义化 CSS 变量定义 |
| `utilities.css` | `src/ui/styles/utilities.css` | 语义化工具类 |
| `default.css` | `src/ui/styles/themes/default.css` | 默认蓝色主题 |
| `dark.css` | `src/ui/styles/themes/dark.css` | 暗色主题 |
| `industrial.css` | `src/ui/styles/themes/industrial.css` | 工业风主题 |
| `emerald.css` | `src/ui/styles/themes/emerald.css` | 翡翠绿主题 |
| `rose.css` | `src/ui/styles/themes/rose.css` | 玫瑰红主题 |
| `amber.css` | `src/ui/styles/themes/amber.css` | 琥珀色主题 |
| `cyan.css` | `src/ui/styles/themes/cyan.css` | 青色主题 |
| `violet.css` | `src/ui/styles/themes/violet.css` | 紫罗兰主题 |

#### 品牌定制面板组件（4 个，Week 21-22 建立）

| 组件 | 路径 | 说明 |
|---|---|---|
| `BrandEditor` | `src/ui/appearance/BrandEditor.tsx` | 可视化品牌色调整 |
| `ThemeMarket` | `src/ui/appearance/ThemeMarket.tsx` | 主题市场 |
| `TypographyPanel` | `src/ui/appearance/TypographyPanel.tsx` | 字体配置 |
| `PreviewFrame` | `src/ui/appearance/PreviewFrame.tsx` | 实时预览 |

---

## Part H · 部署与运维

### H.1 部署架构

```
GitHub Repo
  ├── main branch → Cloudflare Pages (production)
  │   ├── Static assets (SSG pages)
  │   ├── Worker (SSR + API via Hono)
  │   └── Bindings: D1, KV, R2, Queues
  └── workers/consumer → Cloudflare Workers (separate)
      ├── email-queue consumer
      ├── notify-queue consumer
      └── SLA cron (every 5 min + daily 09:07)
```

### H.2 CI/CD 流水线（v5.0 目标态）

```yaml
# .github/workflows/ci.yml
name: CI
on: [push, pull_request]
jobs:
  lint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
      - run: npm ci
      - run: npx tsc --noEmit

  unit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
      - run: npm ci
      - run: npm run test:unit

  integration:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
      - run: npm ci
      - run: npx vitest run --config vitest.integration.config.ts

  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
      - run: npm ci
      - run: npm run build:full

  e2e:
    needs: build
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
      - run: npm ci
      - run: npx playwright install --with-deps
      - run: npm test

  lighthouse:
    needs: build
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: npx @lhci/cli autorun

  deploy:
    if: github.ref == 'refs/heads/main'
    needs: [lint, unit, integration, build, e2e]
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: npm run deploy:all
```

### H.3 监控与告警

| 触发条件 | 渠道 | 阈值 |
|---|---|---|
| API 错误率 > 1% / 5min | Slack | 立即 |
| 询盘 1h 未响应 | Slack + Email | 工作时间内 |
| SLA cron 失败 | Slack | 立即 |
| Resend bounce 率 > 5% | Slack | 每日聚合 |
| D1 写入 > 80% 免费额度 | Slack | 警告 |
| KV 读取 > 80% 免费额度 | Slack | 警告 |

### H.4 Cloudflare 免费层用量预估

| 资源 | 免费额度 | v5.0 预估 | 状态 |
|---|---|---|---|
| Workers 请求 | 10 万/天 | 2-5 万 | ✅ |
| D1 读 | 500 万/天 | 50 万 | ✅ |
| D1 写 | 10 万/天 | 5 千 | ✅ |
| D1 存储 | 5 GB | < 1 GB | ✅ |
| R2 存储 | 10 GB | 2-5 GB | ✅ |
| R2 A 类操作 | 100 万/月 | 1 万 | ✅ |
| KV 读 | 10 万/天 | 5 万 | ⚠️ 接近 |
| KV 写 | 1000/天 | 200 | ✅ |
| Queues 操作 | 10 万/月 | 5 千 | ✅ |
| Resend 邮件 | 100/天 | 50-80 | ⚠️ EDM 后可能超 |

---

## Part I · 24 周执行路线图（已调整优先级）

> **调整说明：** 基于主题 UI 系统评估结论，将 Design Token 层从 Week 21-22（M14）前置到 Week 1-4（架构重构阶段），组件迁移时顺带替换 1047 处硬编码颜色。M14 第二期（主题平台 + 通用组件库）保留在 Week 21-22。

### I.1 总体节奏

```
Week  1-4:  架构 v4.0 重构 + Design Token 层建立（M14 第一期前置）
Week  5-6:  M5 SLA 看板 + 自动分派（完成 M5 剩余工作）
Week  7-8:  M1 智能询价表单 + M2 产品对比/购物篮
Week  9-10: M3 多入口悬浮按钮 + M4 Exit-intent 弹窗
Week 11-12: M6 客户门户增强 + M7 报价单系统
Week 13-14: M8 CRM-Lite（客户档案 + 线索评分 + 任务）
Week 15-16: M9 EDM 邮件营销
Week 17-18: M10 业务分析仪表盘
Week 19-20: M11 A/B 实验平台 + M12 特性开关
Week 21-22: M13 可观测性 + M14 主题平台 + 通用组件库（第二期）
Week 23-24: M15 测试加固 + M16 文档 + 上线
```

### I.2 详细周计划

#### Week 1-4 · 架构 v4.0 重构 + Design Token 层

| 周 | 阶段 | 产出 |
|---|---|---|
| W1 | 阶段 0-1 | 基础设施 + Repository 层（11 个 Repository） |
| W2 | 阶段 2-3 | Service 层 + EventBus + 订阅注册 |
| W3 | 阶段 4-5 | ConfigService + Policy 矩阵 + 鉴权统一 |
| W4 | 阶段 6-7 + Token 层 | 目录迁移到 features/ + CMS Engine 泛化 + **Design Token 层建立 + 1047 处颜色替换** |

#### Week 5-6 · M5 SLA 看板 + 自动分派

| 周 | 任务 | 产出 |
|---|---|---|
| W5 | 路由增强 | 6 个新端点（kanban/assign/sla-config/recompute） |
| W5 | 自动分派 | pickAssignee() + RoundRobin + 规则引擎 |
| W6 | 前端组件 | InquiryKanban + KanbanCard + SlaBadge + AssigneePicker + Timeline + SlaConfig |
| W6 | 集成测试 | SLA 端到端流程测试 |

#### Week 7-8 · M1 智能询价表单 + M2 产品对比

| 周 | 任务 | 产出 |
|---|---|---|
| W7 | M1 表单 | InquiryStepperForm（多步骤）+ AttachmentUploader（拖拽上传） |
| W7 | M1 字段 | MOQ/目标价/交期/目的港/应用行业/OEM/FOB/CIF 字段 |
| W8 | M2 对比 | CompareDrawer（产品对比抽屉）+ InquiryCart（购物篮） |
| W8 | M2 后端 | 购物篮 API + 对比数据 API |

#### Week 9-10 · M3 多入口 + M4 Exit-intent

| 周 | 任务 | 产出 |
|---|---|---|
| W9 | M3 悬浮按钮 | ContactFAB（WhatsApp/Email/LiveChat 三入口） |
| W9 | M3 后端 | LiveChat 消息 API + WhatsApp 集成 |
| W10 | M4 Exit-intent | ExitIntentModal（鼠标离开页面触发） |
| W10 | M4 后端 | 弹窗展示/转化埋点 |

#### Week 11-12 · M6 客户门户增强 + M7 报价单

| 周 | 任务 | 产出 |
|---|---|---|
| W11 | M6 门户 | 客户门户增强（询盘详情/消息/附件下载） |
| W11 | M7 报价 | QuoteEditor + QuoteList + QuotePreview |
| W12 | M7 报价 | 报价状态机 + PDF 生成 + 邮件发送 |
| W12 | M7 客户端 | 客户查看报价 + 确认/拒绝 |

#### Week 13-14 · M8 CRM-Lite

| 周 | 任务 | 产出 |
|---|---|---|
| W13 | CRM 数据 | 5 张表 + Repository + Service |
| W13 | CRM 前端 | CustomerList + CustomerDetail + CustomerTimeline |
| W14 | 线索评分 | LeadScoreCard + 规则引擎（行为分+公司分） |
| W14 | 任务管理 | TaskBoard + 任务 CRUD |

#### Week 15-16 · M9 EDM 邮件营销

| 周 | 任务 | 产出 |
|---|---|---|
| W15 | EDM 数据 | 4 张表 + Repository + Service |
| W15 | EDM 前端 | EmailTemplateEditor + CampaignList |
| W16 | EDM 自动化 | inquiry-followup / quote-followup / reactivation / new-product |
| W16 | EDM 合规 | 退订管理 + SPF/DKIM 校验 |

#### Week 17-18 · M10 业务分析

| 周 | 任务 | 产出 |
|---|---|---|
| W17 | 分析后端 | 漏斗计算 + 产品热度 + 销售排行 API |
| W18 | 分析前端 | FunnelChart + ProductHeatMap + SalesLeaderboard |

#### Week 19-20 · M11 A/B 实验 + M12 特性开关

| 周 | 任务 | 产出 |
|---|---|---|
| W19 | M11 实验 | 4 张表 + 实验 CRUD + 分组算法 + 结果统计 |
| W19 | M12 开关 | FeatureFlag 表 + KV 缓存 + 前端 `<Feature>` 组件 |
| W20 | 集成 | 实验 + 开关联动（开关控制实验启用） |

#### Week 21-22 · M13 可观测性 + M14 主题平台 + 通用组件库（第二期）

| 周 | 任务 | 产出 |
|---|---|---|
| W21 | M13 可观测 | logger 增强（trace_id）+ metrics 埋点 + tracer |
| W21 | M13 定时 | metric-rollup cron（KV → D1 聚合） |
| W22 | M14 主题平台 | BrandEditor + ThemeMarket + TypographyPanel + PreviewFrame |
| W22 | M14 组件库 | 12 个通用 UI 组件（DataTable/FormBuilder/Modal/Stepper/FilterBar/EmptyState/KpiCard/FunnelChart/Timeline/StatusBadge/KanbanBoard/AssigneePicker） |

#### Week 23-24 · M15 测试加固 + M16 文档 + 上线

| 周 | 任务 | 产出 |
|---|---|---|
| W23 | M15 测试 | Vitest 覆盖 ≥ 60% + Playwright 关键路径 20 条 |
| W23 | M15 性能 | Lighthouse ≥ 90 + 图片优化 + 代码分割 |
| W24 | M16 文档 | architecture.md + adding-a-feature.md + 5 篇 ADR |
| W24 | 上线 | 灰度发布 → 全量 → 监控 |

### I.3 里程碑检查点

| 里程碑 | 周 | 检查项 |
|---|---|---|
| M-A | W4 | `src/lib/` 目录消失，所有 import 使用 alias，tsc 零错误，**Design Token 层建立，1047 处硬编码颜色已替换** |
| M-B | W6 | SLA 看板可用，自动分派生效，SLA 红黄绿灯正确 |
| M-C | W8 | 智能询价表单上线，产品对比+购物篮可用 |
| M-D | W12 | 报价单系统完整（创建→发送→客户确认→订单） |
| M-E | W14 | CRM 客户 360° 视图可用，线索评分自动计算 |
| M-F | W16 | EDM 自动化流程跑通（询盘跟进+报价跟进+再激活） |
| M-G | W18 | 业务分析仪表盘上线（漏斗+热度+排行） |
| M-H | W20 | A/B 实验平台可用，特性开关控制实验启用 |
| M-I | W22 | 可观测性埋点全覆盖，主题平台+通用组件库完成 |
| M-J | W24 | 测试覆盖 ≥ 60%，Lighthouse ≥ 90，文档齐全，正式上线 |

### I.4 风险与缓解

| 风险 | 概率 | 影响 | 缓解措施 |
|---|---|---|---|
| D1 免费额度超限 | 低 | 高 | 提前监控，必要时升级付费计划 |
| Resend 邮件额度超限 | 中 | 中 | EDM 前评估是否需要升级 Resend 计划 |
| KV 读取接近免费额度 | 中 | 低 | ConfigService 缓存 TTL 调大，减少 KV 读取 |
| 架构重构引入回归 bug | 中 | 高 | 阶段 8 测试加固前置，每阶段跑全量 E2E |
| Design Token 替换遗漏 | 中 | 中 | 建立 lint 规则禁止硬编码 Tailwind 颜色；CI 中 grep 检查 |
| 报价 PDF 渲染兼容性 | 低 | 中 | jspdf 已验证，多浏览器测试 |
| EDM 邮件被标记为垃圾 | 中 | 中 | SPF/DKIM/DMARC 配置，Resend 信誉管理 |
| 团队人力不足 | 中 | 高 | 按优先级裁剪：M11/M12/M13 可延后 |

---

## 附录 A · 关键代码片段索引

| 代码 | 文件 | 行 |
|---|---|---|
| SLA 计算 | `src/lib/inquiry-sla.ts` | 1-200 |
| SLA cron | `workers/consumer/src/index.ts` | scheduled handler |
| 询盘路由 | `src/lib/inquiry-routes.ts` | 1-500 |
| CMS 路由 | `src/lib/cms-routes.ts` | 1-800 |
| 审计日志 | `src/lib/audit.ts` | 1-200 |
| 站点设置 | `src/lib/settings.ts` | 1-150 |
| 认证工厂 | `src/lib/auth.ts` | 1-100 |
| Hono 入口 | `src/lib/hono.ts` | 1-80 |
| Astro 中间件 | `src/middleware.ts` | 1-60 |
| 错误体系 | `src/core/errors.ts` | 1-120 |
| HTTP 工具 | `src/core/http.ts` | 1-80 |
| 日志工具 | `src/core/logger.ts` | 1-60 |
| 邮件模板 | `workers/consumer/src/email.ts` | 1-200 |
| 通知模板 | `workers/consumer/src/notification.ts` | 1-150 |
| 迁移文件 | `migrations/consolidated.sql` | 完整 schema |
| SLA 迁移 | `migrations/0009_inquiry_sla.sql` | SLA 字段 |

## 附录 B · 环境变量清单

| 变量 | 用途 | 来源 |
|---|---|---|
| `RESEND_API_KEY` | 邮件发送 | Resend |
| `DEEPSEEK_API_KEY` | AI 文章生成 | DeepSeek |
| `TONGYI_API_KEY` | AI 图片生成 | 阿里云 |
| `UNSPLASH_ACCESS_KEY` | 图片搜索 | Unsplash |
| `TURNSTILE_SECRET_KEY` | 人机验证 | Cloudflare |
| `AKISMET_API_KEY` | 垃圾评论过滤 | Akismet |
| `GSC_CLIENT_EMAIL` | GSC 服务账号 | Google |
| `GSC_PRIVATE_KEY` | GSC 私钥 | Google |
| `SLACK_WEBHOOK_URL` | Slack 通知 | Slack |
| `DISCORD_WEBHOOK_URL` | Discord 通知 | Discord |
| `WECOM_WEBHOOK_URL` | 企业微信通知 | WeCom |
| `BETTER_AUTH_SECRET` | 认证密钥 | 自生成 |
| `BETTER_AUTH_URL` | 认证 URL | 部署域名 |
| `ADMIN_DOMAIN` | 管理后台域名 | Cloudflare |
| `PUBLIC_DOMAIN` | 公开站点域名 | Cloudflare |
| `SITE_URL` | 站点 URL | Cloudflare |
| `ENVIRONMENT` | 环境标识 | wrangler.toml |

## 附录 C · npm scripts 清单

| 命令 | 用途 |
|---|---|
| `npm run dev` | 本地开发（Astro + Wrangler） |
| `npm run build` | Astro SSG 构建 |
| `npm run build:full` | 完整构建（export-content + build） |
| `npm run export-content` | 导出 CMS 内容到 JSON |
| `npm run deploy` | 部署 Pages |
| `npm run deploy:all` | 部署 Pages + Workers |
| `npm run db:migrate:local` | 本地 D1 迁移 |
| `npm run db:migrate:prod` | 生产 D1 迁移 |
| `npm run db:seed` | 种子数据 |
| `npm run test:unit` | Vitest 单元测试 |
| `npm run test:integration` | Vitest 集成测试（miniflare） |
| `npm test` | Playwright E2E |
| `npm run lint` | tsc --noEmit |
| `npm run typecheck` | astro check |
| `npm run preview` | 预览构建产物 |
| `npm run cf-typegen` | 生成 Cloudflare 绑定类型 |