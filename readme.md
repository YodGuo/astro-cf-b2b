# B2B 独立站全栈架构与功能方案

- **版本**：v3.6.1
- **日期**：2026-05-11
- **基于**：Astro 6.x + Cloudflare Free Plan
- **状态**：全部核心功能已落地，前台 SSG + 客户门户 + 管理后台 + 安全防护 + 异步通知 + AI 智能 + 数据库合并 + 跨设备同步 + 询盘对话 + 首页信任建设全链路打通

---

## 目录

1. [项目概述](#1-项目概述)
2. [技术选型总览](#2-技术选型总览)
3. [快速开始](#3-快速开始)
4. [项目结构](#4-项目结构)
5. [系统架构](#5-系统架构)
6. [前台功能](#6-前台功能)
7. [客户门户](#7-客户门户)
8. [管理后台](#8-管理后台)
9. [API 路由体系](#9-api-路由体系)
10. [认证与权限](#10-认证与权限)
11. [数据库设计](#11-数据库设计)
12. [内容管理与 CMS](#12-内容管理与-cms)
13. [多语言 i18n](#13-多语言-i18n)
14. [主题系统](#14-主题系统)
15. [搜索系统](#15-搜索系统)
16. [安全防护](#16-安全防护)
17. [邮件与通知](#17-邮件与通知)
18. [SEO 与 OG](#18-seo-与-og)
19. [AI 内容生成](#19-ai-内容生成)
20. [E2E 测试](#20-e2e-测试)
21. [CI/CD 与部署](#21-cicd-与部署)
22. [环境变量](#22-环境变量)
23. [免费计划限额](#23-免费计划限额)

---

## 1. 项目概述

### 1.1 目标

构建面向全球采购商的 B2B 独立站，核心目标：获取有效询盘、建立专业信任、促进长期合作。网站支持多语言（默认英语），提供产品展示、新闻资讯、FAQ、客户自助门户、管理后台等完整功能。

### 1.2 设计原则

- **零服务费**：所有服务运行在 Cloudflare 免费计划内，月费 $0。
- **性能优先**：前台全静态生成（SSG），全球 CDN 分发，Lighthouse 满分目标。
- **安全第一**：纵深防御，Turnstile + Akismet + 蜜罐 + 速率限制多层防护。
- **Git 原生**：内容通过 Markdown + Git 管理，CI/CD 自动化部署。
- **模块化可扩展**：技术栈统一，不引入重型框架，按需扩展。

### 1.3 核心数据流

```
管理员编辑内容 → D1 写入 → 触发部署 → export-content.mjs 导出 JSON
→ astro build 读取 JSON → 生成静态 HTML → Cloudflare Pages 全球分发
→ 访客访问静态页面（零 RPC）→ 提交询价/评论 → Hono API → D1 写入
→ Queue 异步 → Consumer Worker → Resend 邮件 / Slack 通知
```

---

## 2. 技术选型总览

| 层级 | 技术栈 | 版本 | 说明 |
| --- | --- | --- | --- |
| 前端框架 | Astro | 6.x | Island 架构 + Hybrid SSR，原生支持 Cloudflare |
| UI 组件 | Preact | 10.x（compat 模式） | 轻量客户端岛屿（约 4 KB） |
| CSS 方案 | Tailwind CSS | v4 | 原子化，零运行时，通过 `@theme` 自定义设计令牌 |
| 后端 / API | Hono | 4.x | 轻量路由器，内置中间件，运行于 Cloudflare Workers |
| 部署平台 | Cloudflare Pages | — | 静态资源 + Functions，全球 CDN |
| 数据库 | Cloudflare D1 | — | 5 GB 免费存储，关系型，支持时间点恢复 |
| 对象存储 | Cloudflare R2 | — | 10 GB 免费，零出口费，预签名直传 |
| 键值缓存 | Cloudflare KV | — | 每日 10 万次读，配置缓存（聚合写入） |
| 异步任务 | Cloudflare Queues | — | 消息保留 24 h，用于邮件 / 通知 |
| 认证 | Better Auth | 1.x | Astro / Cloudflare 一等支持，角色管理 |
| 内容管理 | 自建 CMS（Astro + Preact） | — | 内容存于 D1 `cms_*` 表；构建时 export 为 JSON 供 SSG 读取 |
| Markdown | marked | 18.x | 写入时预渲染为 `body_html`，请求 / 构建零渲染开销 |
| 搜索 | Pagefind | — | 静态索引，浏览器端搜索，零服务端依赖 |
| 邮件发送 | Resend | 6.x | 免费 100 封 / 天，HTML 模板 |
| 分析追踪 | GA4 + Microsoft Clarity | — | 行为分析 + 热力图 |
| 安全 | Turnstile + 蜜罐 + Akismet | — | 人机验证 + 内容过滤 |
| AI | DeepSeek API + OpenAI SDK | — | SEO 文章生成 + 质量评分 |
| CI/CD | GitHub Actions + Wrangler | — | 自动构建、索引、部署 |
| E2E 测试 | Playwright | 1.x | 14 个冒烟测试覆盖全站页面 |

---

## 3. 快速开始

### 3.1 环境要求

- Node.js 22+
- npm 9+
- Cloudflare 账号（免费计划即可）
- Wrangler CLI（`npm install -g wrangler`）

### 3.2 本地开发

```bash
# 克隆仓库
git clone <repo-url> && cd b2b-site

# 一键初始化（安装依赖 + 创建 .dev.vars + 数据库迁移 + 种子数据 + 导出内容）
npm run setup

# 启动开发服务器
npm run dev
# → http://localhost:4321
# → 管理后台: http://localhost:4321/admin/login
# → 客户门户: http://localhost:4321/account/login
```

### 3.3 构建与部署

```bash
# 导出 D1 内容 → JSON + Astro 构建
npm run build:full

# 构建 + Pagefind 搜索索引
npm run build:with-search

# 一键部署 Pages + Consumer Worker
npm run deploy:all
```

**推荐**：配置 GitHub Actions 自动部署（见 [§21.1](#211-github-actions-自动部署)），之后只需 `git push` 即可自动完成全部部署。

### 3.4 运行测试

```bash
# 运行 E2E 测试（自动启动 dev server）
npm test

# 交互式 UI 模式
npm run test:ui
```

### 3.5 种子数据管理员账号

| 邮箱 | 密码 | 角色 |
| --- | --- | --- |
| `admin@b2b.local` | `admin123` | admin |
| `operator@b2b.local` | `operator123` | operator |
| `editor@b2b.local` | `editor123` | editor |
| `customer@b2b.local` | `customer123` | customer |

---

## 4. 项目结构

```
b2b-site/
├── astro.config.ts                 # Astro 配置（Cloudflare 适配器、i18n、sitemap、robots-txt）
├── wrangler.toml                   # Cloudflare 绑定（D1/KV/R2/Queues）
├── playwright.config.ts            # Playwright E2E 测试配置
├── package.json                    # 依赖与脚本
├── tsconfig.json                   # TypeScript 配置
├── .dev.vars.example               # 本地环境变量模板
├── .gitignore                      # Git 忽略规则
│
├── migrations/                     # D1 数据库迁移
│   ├── consolidated.sql             # 全部迁移合并文件（v3.6.0）
│   ├── 0001_init.sql               # 核心表（用户/CMS/业务/审计/SEO）
│   ├── 0002_api_configs.sql        # API 配置表（第三方服务密钥）
│   ├── 0003_translations.sql       # 多语言翻译表 + 中英文种子数据
│   ├── 0004_inquiry_notes.sql      # 询盘内部备注表
│   ├── 0005_product_specs.sql      # 产品规格参数（ALTER）
│   └── 0006_ai_classification.sql  # AI 分类字段（ALTER）
│
├── scripts/
│   ├── export-content.mjs          # D1 cms_* → src/data/content-export.json
│   ├── deploy-trigger.mjs          # Cloudflare Pages 直接部署触发（备选方案）
│   ├── package-source.ps1          # PowerShell 源码打包脚本
│   └── seed/                       # 开发环境种子数据
│       ├── dev-admin.sql           # 管理员账号（4 个角色）
│       ├── dev-content.sql         # 示例产品/新闻/FAQ
│       ├── dev-comments.sql        # 示例评论
│       └── dev-settings.sql        # 站点设置
│
├── src/
│   ├── middleware.ts               # Astro 中间件（/admin/* /account/* 鉴权 + 域名守卫）
│   ├── content.config.ts           # Astro 内容集合配置（预留）
│   ├── env.d.ts                    # Cloudflare 环境变量类型声明（Env 接口）
│   │
│   ├── pages/                      # 页面路由（Astro 文件路由）
│   │   ├── index.astro             # 首页（Hero + 精选产品 + 新闻 + FAQ）
│   │   ├── about/index.astro       # 关于我们
│   │   ├── faq/index.astro         # FAQ（分类折叠展示）
│   │   ├── inquiry/index.astro     # 独立询价页
│   │   ├── search.astro            # 搜索页（Pagefind 集成）
│   │   ├── og.png.ts               # OG 图片生成端点（SVG 动态生成）
│   │   ├── products/
│   │   │   ├── index.astro         # 产品列表（标签筛选）
│   │   │   └── [slug].astro        # 产品详情（含侧边栏询价表单）
│   │   ├── news/
│   │   │   ├── index.astro         # 新闻列表
│   │   │   └── [slug].astro        # 新闻详情（含评论组件）
│   │   ├── tag/[tag].astro         # 标签聚合页（按标签聚合产品/新闻）
│   │   ├── account/                # 客户门户（SSR，需登录）
│   │   │   ├── index.astro         # 仪表盘（统计数据 + 最近询盘）
│   │   │   ├── inquiries.astro     # 询盘历史（分页列表 + 详情）
│   │   │   ├── inquiries/          # 询盘详情
│   │   │   │   └── [id].astro      # 对话区 + 报价下载 + 回复表单
│   │   │   ├── profile.astro       # 个人资料（修改姓名/密码）
│   │   │   ├── login.astro         # 登录页
│   │   │   ├── forgot-password.astro # 忘记密码
│   │   │   └── reset-password.astro  # 重置密码
│   │   ├── admin/                  # 管理后台（SSR，需 admin 角色）
│   │   │   ├── index.astro         # 仪表盘（重定向到 CMS 产品）
│   │   │   ├── login.astro         # 登录页
│   │   │   ├── cms/[collection]/   # CMS 内容管理（动态路由）
│   │   │   │   ├── index.astro     # 列表（分页、搜索、状态筛选）
│   │   │   │   ├── new.astro       # 新建
│   │   │   │   └── [slug]/edit.astro # 编辑
│   │   │   ├── inquiries/          # 询盘管理
│   │   │   │   ├── index.astro     # 列表
│   │   │   │   └── [id].astro      # 详情（对话 + 报价上传 + 状态变更）
│   │   │   ├── comments/           # 评论审核
│   │   │   │   └── index.astro     # 待审/通过/垃圾处理
│   │   │   ├── customers/          # 客户管理
│   │   │   │   └── index.astro     # 客户列表 + 生成测试账号
│   │   │   ├── users/              # 用户管理
│   │   │   │   └── index.astro     # 用户 CRUD + 角色管理
│   │   │   ├── media/              # 媒体库（R2）
│   │   │   │   └── index.astro     # 上传/浏览/删除
│   │   │   ├── settings/           # 站点设置
│   │   │   │   └── index.astro     # 基本/SEO/主题/域名分 Tab
│   │   │   ├── notifications/      # 通知配置
│   │   │   │   └── index.astro     # Slack/Discord/企业微信 Webhook
│   │   │   ├── api-settings/       # API 密钥管理
│   │   │   │   └── index.astro     # Turnstile/Akismet/GA/Clarity 等密钥
│   │   │   ├── translations/       # 多语言翻译管理
│   │   │   │   └── index.astro     # 在线编辑翻译条目
│   │   │   ├── audit-log/          # 操作日志
│   │   │   │   └── index.astro     # 管理员操作记录
│   │   │   ├── ai/generate.astro   # AI 文章生成器
│   │   │   └── seo/                # SEO 分析面板
│   │   │       ├── index.astro     # 仪表盘
│   │   │       ├── keywords.astro  # 关键词分析
│   │   │       ├── content.astro   # 内容表现
│   │   │       ├── technical.astro # 技术健康检查
│   │   │       └── ai.astro        # AI SEO 工具
│   │   └── api/
│   │       ├── [...route].ts       # Hono 全捕获路由入口（/api/*）
│   │       └── auth/[...all].ts    # Better Auth 认证端点
│   │
│   ├── components/
│   │   ├── public/                 # 前台公共组件
│   │   │   ├── Header.astro        # 全局导航（含搜索入口、询价篮、语言切换按钮、移动端侧边栏抽屉）
│   │   │   ├── Footer.astro        # 全局页脚（含社交链接、版权信息）
│   │   │   ├── LanguageModal.tsx   # 语言切换模态弹窗（Preact，PC 工具栏 + 移动端侧边栏共用）
│   │   │   ├── InquiryForm.tsx     # 询价表单（Preact，含 Turnstile 验证、附件上传、采购字段）
│   │   │   ├── ProductGallery.tsx  # 产品图片画廊（Preact，含 lightbox 灯箱）
│   │   │   ├── WhatsAppButton.astro # WhatsApp 全站浮动咨询按钮
│   │   │   ├── CommentSection.tsx  # 评论组件（Preact，含 Turnstile 验证）
│   │   │   ├── TurnstileWidget.tsx # Turnstile 验证组件（可复用，接受 siteKey prop）
│   │   │   ├── SearchModal.tsx     # 搜索弹窗（Pagefind，支持 Ctrl+K 快捷键）
│   │   │   ├── BasketIcon.tsx      # 询价篮（localStorage 存储，Header 中显示数量）
│   │   │   └── ClientScript.astro  # GA4 + Clarity 脚本注入
│   │   └── admin/                  # 后台组件
│   │       ├── Sidebar.astro       # 后台侧边栏导航
│   │       ├── ContentList.tsx     # CMS 内容列表（分页、搜索、状态筛选）
│   │       ├── ContentEditor.tsx   # CMS 内容编辑器（表单 + Markdown）
│   │       ├── MarkdownEditor.tsx  # Markdown 编辑器（工具栏 + 实时预览）
│   │       ├── MediaLibrary.tsx    # 媒体库（R2 上传/浏览/删除）
│   │       ├── ImagePicker.tsx     # 图片选择器（从媒体库选择）
│   │       ├── useMedia.ts         # 媒体管理 Hook（上传/列表/删除）
│   │       ├── InquiryList.tsx     # 询盘列表（分页、状态筛选）
│   │       ├── InquiryDetail.tsx   # 询盘详情（对话 + 报价上传 + 状态变更）
│   │       ├── CommentList.tsx     # 评论列表（审核/通过/垃圾处理）
│   │       ├── CustomerList.tsx    # 客户列表（搜索、生成测试账号）
│   │       ├── UserManager.tsx     # 用户管理（CRUD + 角色分配）
│   │       ├── SettingsForm.tsx    # 站点设置表单（多 Tab）
│   │       ├── ThemeSwitcher.tsx   # 主题切换器（7 套预设主题）
│   │       ├── NotificationConfig.tsx  # 通知渠道配置（Slack/Discord/企业微信）
│   │       ├── ApiConfigManager.tsx    # API 密钥管理（12 种第三方服务）
│   │       ├── TranslationManager.tsx  # 翻译管理（按 locale/group 筛选编辑）
│   │       ├── AuditLogList.tsx    # 操作日志列表（分页、筛选）
│   │       ├── DeployButton.tsx    # 部署触发按钮（GitHub Dispatch / Cloudflare API）
│   │       ├── AIArticleGenerator.tsx  # AI 文章生成器（DeepSeek）
│   │       ├── AIContentStats.tsx  # AI 内容统计
│   │       ├── SEODashboard.tsx    # SEO 仪表盘（GSC 数据概览）
│   │       ├── KeywordTable.tsx    # 关键词表格（排名追踪）
│   │       ├── ContentPerformance.tsx  # 内容表现分析
│   │       └── TechnicalHealth.tsx # 技术健康检查
│   │
│   ├── layouts/
│   │   ├── BaseLayout.astro       # 基础布局（OG meta、favicon、JSON-LD）
│   │   ├── PublicLayout.astro     # 前台布局（Header + Footer + WhatsApp + GA/Clarity）
│   │   └── AdminLayout.astro      # 后台布局（Sidebar + 用户信息）
│   │
│   ├── lib/                        # 核心库（业务逻辑层）
│   │   ├── hono.ts                 # /api 路由聚合入口（CORS + 域名守卫 + 子路由挂载）
│   │   ├── auth.ts                 # Better Auth 工厂函数（D1 适配器 + 角色扩展）
│   │   ├── cms-routes.ts           # /api/admin/cms/* 路由（CRUD + 乐观并发 + 审计）
│   │   ├── cms-schemas.ts          # CMS 字段描述符 + Zod 校验 + 集合定义（5 种内容类型）
│   │   ├── inquiry-routes.ts       # 询价 API（公开提交 + 管理 CRUD + 对话消息 + 报价附件）
│   │   ├── inquiry-schemas.ts      # 询价 Zod Schema（含蜜罐字段 + 附件校验 + 采购字段）
│   │   ├── countries.ts            # ISO 3166-1 国家列表（85 个国家/地区，含国旗 emoji）
│   │   ├── comment-routes.ts       # 评论 API（公开读写 + 管理审核）
│   │   ├── comment-schemas.ts      # 评论 Zod Schema（含蜜罐字段）
│   │   ├── account-routes.ts       # /api/account/* 客户门户 API（stats/inquiries/profile/password/messages/quotes）
│   │   ├── user-routes.ts          # /api/admin/users/* 用户管理 API（CRUD + 角色）
│   │   ├── notification-routes.ts  # /api/admin/notifications/* 通知配置 API
│   │   ├── api-config-routes.ts    # /api/admin/api-configs/* API 密钥管理（12 种服务）
│   │   ├── translation-routes.ts   # /api/translations/* 翻译管理 API（公开读 + 管理 CRUD）
│   │   ├── ai-routes.ts            # /api/admin/ai/* AI 生成 API（单篇 + 批量）
│   │   ├── seo-routes.ts           # /api/admin/seo/* SEO 分析 API（概览/关键词/页面）
│   │   ├── gsc-routes.ts           # Google Search Console API（JWT 认证 + 数据拉取）
│   │   ├── security.ts             # verifyTurnstile / checkAkismet（env → D1 fallback）
│   │   ├── audit.ts                # admin_audit_log 写入（14 种操作类型）
│   │   ├── markdown.ts             # marked 预渲染 + slug 生成
│   │   ├── settings.ts             # 站点设置读写（D1 + KV + JSON 三层存储）
│   │   ├── translations.ts         # 多语言翻译加载器（构建时从 JSON 读取）
│   │   ├── content.ts              # content-export.json 加载器（产品/新闻/FAQ/认证/案例/设置）
│   │   ├── domain-guard.ts         # 域名分离中间件（前台/后台域名隔离）
│   │   ├── seo-agent.ts            # DeepSeek SEO 文章生成 Agent（含质量评分）
│   │   ├── image-generator.ts      # AI 图片生成（通义万相 / Unsplash → R2）
│   │   └── middleware/
│   │       └── requireAdmin.ts     # Hono admin 鉴权中间件（session + role 校验）
│   │
│   ├── data/
│   │   ├── content-export.json     # 构建时从 D1 导出的内容（产品/新闻/FAQ/设置）
│   │   └── translation-export.json # 构建时从 D1 导出的翻译
│   │
│   └── i18n/
│       └── config.ts               # 语言配置（支持语言列表、标签、原生名称）
│   │
│   └── styles/
│       └── global.css              # Tailwind v4 + 8 套主题 CSS 变量
│
├── workers/
│   └── consumer/                   # 统一消费者 Worker（处理 email + notify 两个队列）
│       ├── wrangler.toml           # 绑定 email-queue + notify-queue + KV
│       ├── package.json            # 独立依赖（resend）
│       └── src/
│           ├── index.ts            # 队列路由器（按 queue name 分发）
│           ├── email.ts            # Resend 邮件发送 + HTML 模板（询价确认/评论通知）
│           └── notification.ts     # Slack/Discord/企业微信 Webhook 推送
│
├── e2e/
│   └── smoke.spec.ts               # 14 个冒烟测试（全站页面 + OG + robots.txt + sitemap）
│
└── public/
    ├── favicon.svg                  # 网站图标
    └── robots.txt                   # 静态 robots.txt（构建时由 astro-robots-txt 覆盖）
```

---

## 5. 系统架构

### 5.1 架构图

```mermaid
flowchart TD
    subgraph 用户层
        V[匿名访客]
        C[登录采购商]
        A[管理员]
    end

    subgraph Cloudflare 全球网络
        CDN[CDN / DNS / DDoS]
    end

    subgraph Cloudflare Pages
        P1[多语言静态前台<br>首页/产品/新闻/FAQ/About]
        P2[客户门户<br>仪表盘/询盘历史/资料]
        P3[管理后台<br>CMS/询盘/媒体/设置/SEO/AI]
        PF[Pagefind 索引]
    end

    subgraph Hono API
        API[全捕获路由 /api/[...route]]
        Auth[Better Auth]
        Biz[业务逻辑]
    end

    subgraph 异步任务
        EQ[EMAIL_QUEUE]
        NQ[NOTIFY_QUEUE]
        CW[Consumer Worker<br>邮件 + 通知]
    end

    subgraph 数据层
        D1[(D1)]
        R2[(R2)]
        KV[(KV)]
    end

    subgraph 外部服务
        Resend[Resend]
        Turnstile[Turnstile]
        Akismet[Akismet]
        DeepSeek[DeepSeek AI]
        Slack[Slack]
        Discord[Discord]
        WeCom[企业微信]
    end

    V --> CDN --> P1
    C --> CDN --> P2
    A --> CDN --> P3

    P2 --> API
    P3 --> API

    API --> Auth --> Biz
    Biz --> EQ --> CW --> Resend
    Biz --> NQ --> CW --> Slack & Discord & WeCom
    Biz --> Turnstile & Akismet
    API --> D1 & R2 & KV
```

### 5.2 请求生命周期

```
1. 用户请求 → Cloudflare CDN（DDoS 防护、缓存）
2. 静态页面 → 直接返回缓存 HTML（零服务端计算）
3. 动态页面（/admin/*, /account/*）→ Cloudflare Pages Function
4. Function → Astro middleware（鉴权）→ 页面渲染
5. 页面内 API 调用 → /api/* → Hono 路由 → 业务逻辑 → D1/R2/KV
6. 异步任务 → Queue → Consumer Worker → 外部服务
```

### 5.3 渲染策略

| 路由类型 | 策略 | 说明 |
| --- | --- | --- |
| 前台页面（/products, /news, /faq, /about, /, /tag/*, /search） | SSG（静态生成） | 构建时从 content-export.json 读取，零 RPC |
| 客户门户（/account/*） | SSR（服务端渲染） | `prerender = false`，需登录态 |
| 管理后台（/admin/*） | SSR（服务端渲染） | `prerender = false`，需 admin 角色 |
| API 路由（/api/*） | SSR（Hono Workers） | 全捕获路由，按模块挂载子路由 |
| OG 图片（/og.png） | SSR | SVG 动态生成，支持 title/subtitle 参数 |

---

## 6. 前台功能

### 6.1 页面清单

| 页面 | 路由 | 渲染策略 | 数据源 | 说明 |
| --- | --- | --- | --- | --- |
| 首页 | `/` | SSG | content-export.json | Hero + 公司数据 + 客户logo + 认证墙 + 案例 + 精选产品 + 新闻摘要 + FAQ |
| 产品列表 | `/products` | SSG | content-export.json | 标签筛选、网格布局 |
| 产品详情 | `/products/[slug]` | SSG | content-export.json | 图片画廊 + 规格表 + 文档下载 + 侧边栏询价表单 |
| 新闻列表 | `/news` | SSG | content-export.json | 分页展示 |
| 新闻详情 | `/news/[slug]` | SSG | content-export.json | 含评论组件（客户端岛屿） |
| FAQ | `/faq` | SSG | content-export.json | 分类折叠展示 |
| About | `/about` | SSG | content-export.json | 公司介绍 |
| 询价页 | `/inquiry` | SSG | — | 独立询价表单（产品选择 + 采购字段 + 附件上传 + Turnstile） |
| 标签聚合 | `/tag/[tag]` | SSG | content-export.json | 按标签聚合产品/新闻 |
| 搜索页 | `/search` | SSG + Pagefind | Pagefind 索引 | 客户端搜索 UI |
| OG 图片 | `/og.png` | SSR | 查询参数 | SVG 动态生成社交分享图（1200×630） |

### 6.2 询价篮

- 未登录用户使用 `localStorage` 存储，零服务端负担。
- `BasketIcon.tsx` 组件在 Header 中显示篮中数量。
- 登录后自动与 D1 `user_basket` 表同步，合并本地与服务端数据，实现跨设备篮子同步。
- 提交时将篮中产品转为正式询盘写入 D1，触发邮件 / 通知。

### 6.3 新闻评论

- 前端：`CommentSection.tsx` Preact 组件，挂载后拉取已审核评论。
- 提交：含蜜罐字段 + Turnstile 验证，后端写入 D1 且 `status='pending'`。
- 审核：管理后台审核通过后公开显示。
- 邮件通知：评论提交后通过 Queue → Consumer Worker 发送确认邮件。

### 6.4 询价表单

- 前端：`InquiryForm.tsx` Preact 组件，支持产品选择、数量输入、文件附件上传（R2 存储）。
- 安全：3 个分散蜜罐字段 + 双维度速率限制（IP + email，5 次/小时）+ Turnstile 验证 + Akismet 垃圾检测。
- 国家选择：ISO 3166-1 标准国家下拉列表（85 个国家/地区，含国旗 emoji）。
- 采购字段扩展：MOQ 期望、目标单价、交付期限、目的港、应用行业、OEM/FOB/CIF 偏好、付款方式。
- 附件上传：支持 PDF/PNG/JPG/DXF/DWG/XLSX，单文件最大 10MB，最多 5 个文件，上传至 R2 存储。
- 已登录用户自动预填姓名、邮箱、公司信息。
- 后端：写入 `inquiries` + `inquiry_items` + `inquiry_attachments` 三张表，事务性保证。
- 通知：提交后通过 Queue 发送确认邮件 + Slack/Discord/企业微信通知。
- 成功页后续指引：注册追踪、WhatsApp 在线咨询、我的账户入口。

### 6.5 首页信任建设

- **公司数据**：展示经营年限、服务国家数、年产能、工厂面积、工程师数量等关键指标。
- **客户 Logo 墙**：展示合作客户品牌标识，增强信任感。
- **认证展示**：展示 ISO、CE、FDA 等行业认证证书。
- **精选案例**：展示成功合作案例，含行业标签和摘要。

### 6.6 产品图片画廊

- `ProductGallery.tsx` Preact 组件，支持缩略图导航和 lightbox 灯箱。
- 键盘导航：← → 切换图片，Esc 关闭灯箱。
- 图片数据存储在 `cms_products.gallery_images` JSON 列。

### 6.7 产品文档下载

- 产品详情页展示可下载文档列表（规格书、图纸、认证 PDF 等）。
- 文档数据存储在 `cms_products.documents` JSON 列（name、url、size）。

### 6.8 WhatsApp 在线咨询

- `WhatsAppButton.astro` 全站浮动按钮，固定在右下角。
- 悬停展开显示 "WhatsApp" 文字，点击跳转 WhatsApp 对话。
- 号码通过站点设置 `whatsappNumber` 配置。

---

## 7. 客户门户

### 7.1 页面路由

| 页面 | 路由 | 渲染策略 | 说明 |
| --- | --- | --- | --- |
| 登录 | `/account/login` | SSR | Better Auth 邮箱密码登录 |
| 忘记密码 | `/account/forgot-password` | SSR | 输入邮箱发送重置链接 |
| 重置密码 | `/account/reset-password` | SSR | 令牌验证 + 新密码设置 |
| 仪表盘 | `/account` | SSR | 统计数据（进行中/总询盘数）+ 最近询盘 |
| 询盘历史 | `/account/inquiries` | SSR | 分页列表 + 详情弹窗 |
| 询盘详情 | `/account/inquiries/[id]` | SSR | 对话区 + 报价下载 + 回复表单 |
| 个人资料 | `/account/profile` | SSR | 修改姓名/密码 |

### 7.2 API 端点

| 方法 | 路径 | 认证 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/account/stats` | 需登录 | 仪表盘统计数据（openInquiries, totalInquiries） |
| GET | `/api/account/inquiries` | 需登录 | 询盘列表（分页，含产品名称聚合） |
| GET | `/api/account/inquiries/:id` | 需登录 | 询盘详情（含产品明细） |
| GET | `/api/account/inquiries/:id/notes` | 需登录 | 询盘回复记录 |
| GET | `/api/account/inquiries/:id/messages` | 需登录 | 询盘对话消息（客户↔管理员） |
| POST | `/api/account/inquiries/:id/messages` | 需登录 | 发送对话消息 |
| GET | `/api/account/inquiries/:id/quotes` | 需登录 | 询盘报价附件列表 |
| PUT | `/api/account/profile` | 需登录 | 更新个人资料（name） |
| PUT | `/api/account/password` | 需登录 | 修改密码（需验证当前密码） |

所有端点均需登录态，数据隔离 `WHERE user_id = current_user.id`。

### 7.3 鉴权流程

```
1. 用户访问 /account/* → Astro middleware 拦截
2. 检查 Better Auth session cookie
3. 无 session → 302 重定向到 /account/login?next=原路径
4. 有 session → 放行，context.locals.user 注入用户信息
5. 页面内 API 调用 → Hono account-routes 二次校验 session
```

---

## 8. 管理后台

### 8.1 功能模块

| 模块 | 路由 | 说明 |
| --- | --- | --- |
| 仪表盘 | `/admin` | 重定向到 CMS 产品列表 |
| CMS 产品 | `/admin/cms/products` | 产品 CRUD + Markdown 编辑 + 图片上传 + 画廊管理 |
| CMS 新闻 | `/admin/cms/news` | 新闻 CRUD + Markdown 编辑 |
| CMS FAQ | `/admin/cms/faq` | FAQ CRUD + 分类 + 排序 |
| CMS 认证 | `/admin/cms/certifications` | 认证证书 CRUD + 排序（首页信任建设） |
| CMS 案例 | `/admin/cms/cases` | 成功案例 CRUD + 行业标签（首页信任建设） |
| 询盘管理 | `/admin/inquiries` | 列表 + 详情 + 对话 + 报价上传 + 状态变更（new→processing→quoted→closed） |
| 评论审核 | `/admin/comments` | 待审/通过/垃圾处理 |
| 客户管理 | `/admin/customers` | 客户列表 + 搜索 + 一键生成测试账号 |
| 用户管理 | `/admin/users` | 用户 CRUD + 角色管理（admin/operator/editor/customer） |
| 媒体库 | `/admin/media` | R2 上传/浏览/删除，支持图片预览 |
| 站点设置 | `/admin/settings` | 基本/SEO/主题/域名分 Tab |
| 通知配置 | `/admin/notifications` | Slack/Discord/企业微信 Webhook 管理 |
| API 设置 | `/admin/api-settings` | Turnstile/Akismet/DeepSeek/GA/Clarity 等 12 种密钥管理 |
| 翻译管理 | `/admin/translations` | 在线编辑多语言翻译条目，按 locale/group 筛选 |
| 操作日志 | `/admin/audit-log` | 管理员操作记录（分页、筛选） |
| AI 生成 | `/admin/ai/generate` | DeepSeek SEO 文章生成（单篇 + 批量） |
| SEO 分析 | `/admin/seo` | GSC 数据面板 + 关键词分析 + 页面表现 + 技术健康 |

### 8.2 权限模型

- 所有 `/admin/*` 路由由 `src/middleware.ts` 拦截，未登录跳转 `/admin/login`。
- API 层由 `requireAdmin()` 中间件二次校验，role ≠ admin 返回 403。
- 支持角色：`admin`（管理员）、`operator`（运营）、`editor`（编辑）、`customer`（客户）。

### 8.3 操作审计

所有管理操作通过 `audit.ts` 记入 `admin_audit_log` 表：

| 操作类型 | 触发场景 |
| --- | --- |
| `cms.create` | 创建产品/新闻/FAQ/认证/案例 |
| `cms.update` | 编辑产品/新闻/FAQ/认证/案例 |
| `cms.delete` | 删除产品/新闻/FAQ/认证/案例 |
| `media.upload` | 上传媒体文件 |
| `media.delete` | 删除媒体文件 |
| `inquiry.create` | 提交询价 |
| `inquiry.update` | 变更询价状态 |
| `inquiry.note` | 添加询盘备注 |
| `inquiry.message` | 发送对话消息 |
| `inquiry.quote` | 上传报价附件 |
| `comment.create` | 提交评论 |
| `comment.update` | 审核评论 |
| `comment.delete` | 删除评论 |
| `deploy.trigger` | 触发部署 |
| `settings.update` | 修改站点设置 |
| `user.update` | 修改用户信息 |
| `user.delete` | 删除用户 |

每条记录包含：`admin_email`、`action`、`target_type`、`detail`（JSON）、`ip`、`chain_hash`、`prev_hash`、`created_at`。使用 SHA-256 hash-chain 链接前后记录，确保日志不可篡改。

---

## 9. API 路由体系

### 9.1 路由聚合

所有 API 通过 `src/pages/api/[...route].ts` → `src/lib/hono.ts` 统一入口，按功能模块挂载子路由：

```
/api
├── /health                          # 健康检查（D1 连接测试）
├── /inquiry                         # 询价提交（公开，多层防护）
│   └── POST /                       # 提交询价
│   └── POST /upload                 # 上传附件（R2，限 10MB/文件，5 个/次）
├── /comments                        # 评论读写（公开）
│   ├── GET /?post_slug=...          # 获取已审核评论
│   └── POST /                       # 提交评论（status=pending）
├── /translations                    # 翻译读取（公开 + 管理）
│   ├── GET /public/:locale          # 获取某语言全部翻译
│   └── /admin/translations/*        # 管理 CRUD
├── /account/*                       # 客户门户（需登录）
│   ├── GET /stats                   # 仪表盘统计
│   ├── GET /inquiries               # 询盘列表
│   ├── GET /inquiries/:id           # 询盘详情
│   ├── GET /inquiries/:id/messages  # 对话消息
│   ├── POST /inquiries/:id/messages # 发送消息
│   ├── GET /inquiries/:id/quotes    # 报价附件列表
│   ├── PUT /profile                 # 更新资料
│   └── PUT /password                # 修改密码
└── /admin/*                         # 管理后台（需 admin）
    ├── /cms/:collection/*           # CMS CRUD（products/news/faq/certifications/cases）
    │   ├── GET /                    # 列表（分页、搜索、状态筛选）
    │   ├── GET /:slug               # 详情
    │   ├── POST /                   # 创建
    │   ├── PUT /:slug               # 更新（乐观并发控制）
    │   └── DELETE /:slug            # 删除
    ├── /inquiries/*                 # 询盘管理
    │   ├── GET /                    # 列表
    │   ├── GET /:id                 # 详情
    │   ├── PATCH /:id/status        # 状态变更
    │   ├── GET /:id/notes           # 内部备注
    │   ├── POST /:id/notes          # 添加备注
    │   ├── GET /:id/messages        # 对话消息
    │   ├── POST /:id/messages       # 发送消息
    │   ├── GET /:id/quotes          # 报价附件列表
    │   ├── POST /:id/quotes         # 上传报价附件（PDF/XLSX/DOCX）
    │   └── GET /report/attribution  # 转化归因报告
    ├── /comments/*                  # 评论管理
    │   ├── GET /                    # 列表
    │   ├── PATCH /:id/status        # 审核
    │   └── DELETE /:id              # 删除
    ├── /users/*                     # 用户管理
    │   ├── GET /                    # 列表（搜索、角色筛选）
    │   ├── POST /                   # 创建用户
    │   ├── PUT /:id                 # 更新用户
    │   └── DELETE /:id              # 删除用户
    ├── /notifications/*             # 通知配置
    │   ├── GET /                    # 列表
    │   ├── POST /                   # 创建
    │   ├── PUT /:id                 # 更新
    │   └── DELETE /:id              # 删除
    ├── /api-configs/*               # API 密钥管理
    │   ├── GET /                    # 列表（密钥脱敏）
    │   ├── GET /:provider           # 单个配置
    │   ├── PUT /:provider           # 更新
    │   └── DELETE /:provider        # 删除
    ├── /translations/*              # 翻译管理
    │   ├── GET /                    # 列表（locale/group 筛选）
    │   ├── GET /groups              # 分组列表
    │   ├── GET /locales             # 语言列表
    │   ├── GET /export              # 导出全部
    │   ├── POST /                   # 创建
    │   ├── PUT /:id                 # 更新
    │   └── DELETE /:id              # 删除
    ├── /ai/*                        # AI 生成
    │   ├── POST /generate-article   # 单篇生成
    │   └── POST /generate-batch     # 批量生成（最多 5 篇）
    ├── /seo/*                       # SEO 分析
    │   ├── GET /overview            # 概览
    │   ├── GET /keywords            # 关键词列表
    │   └── GET /pages               # 页面表现
    ├── /gsc/*                       # GSC 数据
    │   ├── POST /sync               # 同步 GSC 数据
    │   └── GET /status              # 同步状态
    ├── /media/*                     # R2 媒体管理
    │   ├── GET /                    # 列表
    │   ├── POST /upload             # 上传
    │   └── DELETE /:key             # 删除
    └── /settings                    # 站点设置
        ├── GET /                    # 读取
        └── PUT /                    # 更新
```

### 9.2 域名分离

通过 `domain-guard.ts` 中间件实现前台/后台域名隔离：

- 后台设置 `publicDomain`（如 `example.com`）和 `adminDomain`（如 `cms.example.com`）
- 在前台域名访问 `/admin/*` → 404
- 在后台域名访问前台路由 → 404
- 本地开发（localhost/127.0.0.1/::1/192.168.x.x/10.x.x.x/169.254.x.x/172.x.x.x）自动豁免
- 域名设置缓存在 KV（TTL 60s），减少 D1 查询

### 9.3 CORS

`hono.ts` 中配置 CORS 白名单，来源优先级：

1. `PUBLIC_SITE_URL` 环境变量（始终允许）
2. `ALLOWED_ORIGINS` 逗号分隔额外来源（staging、preview branches）
3. 本地开发自动允许 `localhost:4321` 和 `127.0.0.1:4321`

### 9.4 乐观并发控制

CMS 更新接口使用 `expectedUpdatedAt` 参数实现乐观并发：

```
客户端发送 PUT /api/admin/cms/products/my-product
Body: { ..., expectedUpdatedAt: "2026-05-10T12:00:00Z" }

服务端执行:
UPDATE cms_products SET ... WHERE slug = ? AND updated_at = ?
如果 meta.changes = 0 → 返回 412 Precondition Failed
```

---

## 10. 认证与权限

### 10.1 Better Auth 集成

- 部署于 `src/pages/api/auth/[...all].ts`
- 工厂函数 `createAuth(env)` 在 `src/lib/auth.ts`
- 使用 D1 适配器（Kysely），表名遵循 Better Auth 约定（单数、camelCase）
- 支持邮箱密码登录
- 支持邮箱验证（注册后发送验证邮件，含 HTML 模板）
- 支持忘记密码（邮箱验证码重置密码全流程，含 HTML 模板）
- Session 默认 7 天有效期，每日刷新一次

### 10.2 角色体系

| 角色 | 权限范围 |
| --- | --- |
| `customer` | 客户门户访问、提交询价、查看自己的询盘 |
| `editor` | 内容编辑（CMS 读写） |
| `operator` | 运营管理（询盘处理、评论审核、客户管理） |
| `admin` | 全部权限（用户管理、系统设置、API 配置、部署触发） |

### 10.3 安全增强

- **登录暴力破解防护**：Better Auth rateLimit 插件，15 分钟窗口内最多 5 次尝试
- **双重校验**：Astro middleware（页面级）+ Hono middleware（API 级）两层鉴权
- **Session 管理**：`session_revocations` 表支持管理员强制下线
- **懒清理**：1% 概率触发清理超过 24h 的旧撤销记录

### 10.4 鉴权中间件对比

| 中间件 | 位置 | 作用 | 失败行为 |
| --- | --- | --- | --- |
| Astro middleware | `src/middleware.ts` | 拦截 `/admin/*` 和 `/account/*` 页面请求 | 302 重定向到登录页 |
| requireAdmin() | `src/lib/middleware/requireAdmin.ts` | Hono API 路由 admin 鉴权 | 401/403 JSON 响应 |
| accountApp auth gate | `src/lib/account-routes.ts` | 客户门户 API 鉴权 | 401 JSON 响应 |

---

## 11. 数据库设计

### 11.1 迁移文件

| 文件 | 内容 | 表数量 |
| --- | --- | --- |
| `consolidated.sql` | 全部迁移合并为单一文件（含所有表、索引、视图、种子数据） | 24 张表 + 1 个视图 |
| `0001_init.sql` | Better Auth 表 + CMS 表 + 业务表 + 审计表 + SEO 表 + 索引 + 视图 | 16 张表 + 1 个视图 |
| `0002_api_configs.sql` | API 配置表（第三方服务密钥） | 1 张表 |
| `0003_translations.sql` | 多语言翻译表 + 中英文种子数据（80+ 条） | 1 张表 |
| `0004_inquiry_notes.sql` | 询盘内部备注表（支持管理员备注 + 客户可见回复） | 1 张表 |
| `0005_product_specs.sql` | 产品规格参数字段（cms_products.specs JSON 列） | 0 张表（ALTER） |
| `0006_ai_classification.sql` | AI 分类字段（inquiries.ai_category + ai_priority） | 0 张表（ALTER） |
| `0007_user_basket.sql` | 跨设备篮子同步表（user_basket） | 1 张表 |
| `0008_inquiry_attachments.sql` | 询盘附件表（inquiry_attachments） | 1 张表 |
| consolidated 新增 | 首页信任建设（cms_certifications + cms_cases）+ 产品画廊/文档 + 采购字段 + 对话消息 + 报价附件 | 4 张表 + 多列 ALTER |

### 11.2 核心表

**Better Auth 表**（由 Better Auth 自动管理）：

| 表名 | 用途 |
| --- | --- |
| `user` | 用户（id, name, email, role, emailVerified, image） |
| `session` | 会话（token, userId, expiresAt, ipAddress, userAgent） |
| `account` | 账户（providerId, userId, password） |
| `verification` | 验证（identifier, value, expiresAt） |

**CMS 内容表**：

| 表名 | 关键字段 | 说明 |
| --- | --- | --- |
| `cms_products` | slug, title, description, image, featured, tags, body_md, body_html, status, specs, gallery_images, documents | 产品内容 |
| `cms_news` | slug, title, excerpt, author, tags, body_md, body_html, status, quality_score, source | 新闻内容 |
| `cms_faq` | slug, question, category, display_order, body_md, body_html, status | FAQ 内容 |

**业务表**：

| 表名 | 关键字段 | 说明 |
| --- | --- | --- |
| `inquiries` | customer_email, customer_name, message, status, user_id, landing_page, utm_source, moq, target_price, delivery_deadline, destination_port, industry, trade_terms, payment_method | 询盘主表 |
| `inquiry_items` | inquiry_id, product_slug, product_name, quantity | 询盘明细 |
| `inquiry_attachments` | inquiry_id, r2_key, filename, size, mime | 询盘附件（R2 文件元数据） |
| `inquiry_messages` | inquiry_id, sender_type, sender_id, content | 询盘对话消息（客户↔管理员） |
| `inquiry_quotes` | inquiry_id, filename, r2_key, size, mime, uploaded_by | 询盘报价附件（管理员上传 PDF/XLSX/DOCX） |
| `cms_certifications` | slug, title, image, description, display_order | 认证证书（首页信任建设） |
| `cms_cases` | slug, title, excerpt, image, industry, tags, body_html | 成功案例（首页信任建设） |
| `comments` | post_slug, author_email, content, status | 新闻评论 |
| `site_settings` | key, value | 站点设置（key-value） |
| `notification_configs` | platform, name, webhook_url, enabled, events | 通知渠道配置 |
| `api_configs` | provider, key, secret, extra, enabled | API 密钥配置 |
| `translations` | key, locale, value, group_name, description | 多语言翻译 |
| `admin_audit_log` | admin_email, action, target_type, detail, ip | 操作日志 |
| `session_revocations` | token_fingerprint, revoked_at | 会话撤销 |
| `email_daily_count` | date, sent_count | 邮件日发送计数 |
| `seo_keywords` | keyword, url, clicks, impressions, ctr, position | SEO 关键词数据 |
| `seo_page_performance` | page_url, clicks, impressions, avg_position, ctr | SEO 页面表现 |

### 11.3 存储策略

| 存储层 | 用途 | 读写特征 |
| --- | --- | --- |
| **D1** | 所有结构化数据，单一事实来源 | 读写频繁，通过 API 操作 |
| **R2** | 产品图片、证书 PDF、技术图纸、AI 生成图片 | 写入少，读取多（CDN 缓存） |
| **KV** | 配置缓存（`site_config`、`domain-settings`） | 聚合写入（1 次/保存），高频读取 |
| **content-export.json** | 构建时从 D1 导出，供 SSG 页面零 RPC 读取 | 构建时写入，运行时只读 |

### 11.4 视图

```sql
-- 邮件月度聚合视图（不产生额外写入）
CREATE VIEW IF NOT EXISTS email_monthly_count AS
  SELECT substr(date, 1, 7) AS month, SUM(sent_count) AS total
  FROM email_daily_count GROUP BY 1;
```

---

### 11.5 站点设置键值参考

`site_settings` 表以 key-value 形式存储，支持以下键：

| 键名 | 类型 | 说明 |
| --- | --- | --- |
| `siteName` | string | 公司/站点名称 |
| `tagline` | string | 站点标语 |
| `contactEmail` | string | 联系邮箱 |
| `contactPhone` | string | 联系电话 |
| `logoUrl` | string | Logo 图片 URL |
| `copyrightText` | string | 页脚版权文字 |
| `aboutContent` | HTML | About 页面内容 |
| `homeHeroTitle` | string | 首页 Hero 标题 |
| `homeHeroSubtext` | string | 首页 Hero 副标题 |
| `socialLinks` | JSON | 社交链接（linkedin/youtube/twitter） |
| `publicDomain` | string | 前台域名 |
| `adminDomain` | string | 后台域名 |
| `whatsappNumber` | string | WhatsApp 咨询号码（国际格式） |
| `yearsInBusiness` | string | 经营年限（首页信任建设） |
| `countriesServed` | string | 服务国家数（首页信任建设） |
| `annualCapacity` | string | 年产能（首页信任建设） |
| `factorySize` | string | 工厂面积（首页信任建设） |
| `engineerCount` | string | 工程师数量（首页信任建设） |
| `clientLogos` | JSON 数组 | 客户 Logo URL 列表（首页信任建设） |

---

## 12. 内容管理与 CMS

### 12.1 自建 CMS

五类内容（products/news/faq/certifications/cases）共享一套 UI，通过 `[collection]` 动态路由：

| 路由 | 功能 |
| --- | --- |
| `/admin/cms/:collection` | 列表（分页、搜索、状态筛选） |
| `/admin/cms/:collection/new` | 新建（表单 + Markdown 编辑器） |
| `/admin/cms/:collection/:slug/edit` | 编辑（表单 + Markdown 编辑器 + 乐观并发） |

### 12.2 发布流程

```
1. Admin 在后台编辑内容 → 实时写入 D1（status=draft）
2. 修改 status 为 published
3. 点击"保存并重新部署" → 调用 GitHub Repository Dispatch
   （或 Cloudflare Pages Deploy API 作为备选）
4. GitHub Actions 执行 npm run build:full
5. export-content.mjs 将 D1 内容导出为 content-export.json
6. astro build 读取 JSON 生成静态页面
7. wrangler pages deploy 部署到 Cloudflare Pages
8. 全球 CDN 分发新内容
```

### 12.3 Markdown 渲染

- 写入时通过 `marked` 预渲染为 `body_html`（GFM 模式）
- 前台直接输出 HTML，零运行时渲染开销
- `makeSlug(title)` 自动生成 URL 友好 slug（NFKD 规范化、去重音、限长 80 字符）
- AI 生成内容额外经过 `sanitize.ts` 的 DOMPurify 净化（防御 prompt injection 导致的 XSS）

### 12.4 内容导出脚本

`scripts/export-content.mjs` 的工作流程：

```
1. 通过 wrangler d1 execute 执行 SQL 查询
2. 导出 products（status=published，按 featured + published_at 排序，含 gallery_images + documents + specs）
3. 导出 news（status=published，按 published_at 排序）
4. 导出 faq（status=published，按 category + display_order 排序）
5. 导出 certifications（status=published，按 display_order 排序）
6. 导出 cases（status=published，按 published_at 排序）
7. 导出 site_settings（全部 key-value）
8. 导出 translations（全部 locale + key + value）
9. 合并写入 src/data/content-export.json
```

支持 `--local`（本地开发）和 `--remote`（CI 环境）两种模式。

---

## 13. 多语言 i18n

### 13.1 架构

- Astro 内置 i18n：`defaultLocale: 'en'`，`locales: ['en', 'zh']`
- 英文无前缀（`/products`），中文带前缀（`/zh/products`）
- 语言列表从 `src/i18n/config.ts` 纯配置文件读取，新增语言只需修改此文件
- Header 右上角 🌐 地球图标 + 当前语言按钮，点击弹出居中模态窗展示所有支持语言
- 移动端侧边栏顶部同样提供语言切换入口，复用同一模态弹窗
- 模态弹窗点击任意语言项立即切换页面语言，自动保留当前页面路径
- 翻译数据存储在 D1 `translations` 表
- 构建时导出为 `translation-export.json` 供 SSG 读取
- 运行时可通过 API `GET /api/translations/public/:locale` 获取

### 13.2 翻译系统

- `src/lib/translations.ts`：构建时加载器，提供 `t(locale, key, fallback)` 函数
- 后台 `/admin/translations`：在线编辑翻译条目，按 locale/group 筛选
- 公开 API：`GET /api/translations/public/:locale` 返回该语言全部翻译
- 种子数据：`0003_translations.sql` 包含 80+ 条中英文默认翻译

### 13.3 翻译分组

| 分组 | 内容 | 条目数 |
| --- | --- | --- |
| `nav` | 导航链接（Home, Products, News, FAQ, About, Inquire, Login, Search） | 8 |
| `home` | 首页 Hero + CTA + 区块标题 | 12 |
| `products` | 产品页（标题、描述、计数、空状态） | 5 |
| `news` | 新闻页 | 3 |
| `faq` | FAQ 页 | 2 |
| `about` | About 页 | 2 |
| `inquiry` | 询价页 | 5 |
| `search` | 搜索页 | 3 |
| `footer` | 页脚（标题、链接、版权） | 10 |
| `common` | 通用 UI 文本 | 5 |

### 13.4 使用方式

```astro
---
// 在 Astro 页面中使用翻译
import { getTranslations } from '../lib/translations';

const lang = Astro.currentLocale ?? 'en';
const tr = getTranslations(lang);
const _t = (key: string, fallback: string) => tr[key] ?? fallback;
---

<h1>{_t('home.heroTitle', 'Industrial-Grade Manufacturing Solutions')}</h1>
```

---

## 14. 主题系统

### 14.1 技术原理

基于 CSS 自定义属性 + Tailwind v4 `@theme` 指令，通过 `<html data-theme="...">` 切换整套视觉风格。所有颜色通过 `--color-brand-*` 变量引用，切换主题只需更换 CSS 变量值。

### 14.2 预设主题

| 主题 | 主色调 | 风格特征 |
| --- | --- | --- |
| `default` | 蓝色 `#3b82f6` | 专业商务，圆角卡片 |
| `industrial` | 灰蓝 `#64748b` | 工业硬朗，直角边框 |
| `tech-dark` | 靛蓝 `#6366f1` | 深色科技风 |
| `emerald` | 翠绿 `#10b981` | 环保柔和 |
| `rose` | 玫红 `#f43f5e` | 活力现代 |
| `amber` | 琥珀 `#f59e0b` | 温暖专业 |
| `cyan` | 青色 `#06b6d4` | 清新科技 |
| `violet` | 紫色 `#8b5cf6` | 创意优雅 |

### 14.3 CSS 变量体系

```css
[data-theme="default"] {
  --color-brand-50: #f0f4f8;   /* 最浅背景 */
  --color-brand-100: #d9e2ec;  /* 浅背景/边框 */
  --color-brand-500: #3b82f6;  /* 主色 */
  --color-brand-600: #2563eb;  /* hover 状态 */
  --color-brand-700: #1d4ed8;  /* active 状态 */
  --color-brand-900: #1e3a8a;  /* 深色文字 */
}
```

### 14.4 管理

- 后台 `/admin/settings` → 主题 Tab 可切换预设主题
- `ThemeSwitcher.tsx` 组件提供实时预览
- 修改后保存，全站生效（通过 `<html data-theme>` 属性）

---

## 15. 搜索系统

### 15.1 Pagefind 集成

- 构建后运行 `npx pagefind --site dist/client` 生成静态索引
- 索引文件存储在 `dist/client/pagefind/` 目录
- 前端 `SearchModal.tsx` 组件提供搜索 UI
- 支持键盘快捷键（`Ctrl+K` / `Cmd+K`）唤起搜索弹窗
- 搜索结果包含标题、摘要、链接，支持按语言过滤

### 15.2 搜索页面

- `/search` 页面提供完整搜索体验
- 包含搜索框 + 结果列表
- 支持空状态提示和搜索建议

### 15.3 安全

- `SearchModal.tsx` 使用 DOMPurify 净化搜索结果中的 HTML，防止 XSS

---

## 16. 安全防护

### 16.1 多层防护体系

| 层级 | 措施 | 实现位置 | 说明 |
| --- | --- | --- | --- |
| 边缘层 | Cloudflare WAF + DDoS | CDN 配置 | 自动防护 |
| 传输层 | HTTPS only | Cloudflare 自动 | 强制加密 |
| 应用层 | 双维度速率限制（IP + email） | `inquiry-routes.ts` / `comment-routes.ts` | KV 计数器，5 次/小时/IP + 5 次/小时/email |
| 验证层 | Turnstile 人机验证 | `TurnstileWidget.tsx` + `verifyTurnstile()` | 无感验证 |
| 内容层 | Akismet 垃圾检测 | `checkAkismet()` | 评论/询价内容检测 |
| 表单层 | 蜜罐字段（3 个分散） | `hp` / `hpPhone` / `hpWebsite` 隐藏字段 | 机器人自动填充，不同 label/name 防识别 |
| 认证层 | 登录暴力破解防护 | Better Auth rateLimit | 15 分钟/5 次 |
| 数据层 | 乐观并发控制 | CMS 更新接口 | 防止编辑冲突 |
| 会话层 | Session 撤销 | `session_revocations` 表 | 管理员强制下线 |

### 16.2 Turnstile 集成

- `TurnstileWidget.tsx`：可复用 CAPTCHA 组件，接受 `siteKey` prop
- `verifyTurnstile()`：服务端验证函数
  - 优先读环境变量 `TURNSTILE_SECRET_KEY`
  - Fallback 到 D1 `api_configs` 表（支持后台 UI 配置）
  - 未配置密钥时自动跳过（向后兼容）
- 已集成到：询价表单（`InquiryForm.tsx`）、评论表单（`CommentSection.tsx`）

### 16.3 Akismet 集成

- `checkAkismet()`：服务端垃圾检测函数
  - 优先读环境变量 `AKISMET_API_KEY`
  - Fallback 到 D1 `api_configs` 表
  - 返回 `'spam'` / `'ham'` / `'unknown'`（未配置时）
- 评论提交时自动检测，标记疑似垃圾（`status='spam'`）
- 询价提交时也进行检测

### 16.4 其他安全措施

- **CORS**：显式白名单，仅允许配置的域名
- **Webhook Secret 哈希**：`webhook_configs.secret` 使用 HMAC-SHA256 哈希存储，数据库泄露不暴露明文密钥
- **API 密钥脱敏**：`api-config-routes.ts` 返回密钥时自动脱敏（`maskKey()`）
- **XSS 防护**：`sanitize.ts` 使用 DOMPurify（Node.js 环境）或增强正则（Workers 环境）双层防御，剥离 `<script>`、`<svg>`、事件处理器和 `javascript:` URL
- **SQL 注入防护**：全部使用参数化查询（`?` 占位符 + `.bind()`），表名通过 `TABLE_BY_COLLECTION` 映射表收口
- **审计日志完整性**：`admin_audit_log` 使用 SHA-256 hash-chain（`chain_hash` + `prev_hash`），每条记录链接前一条，篡改可检测
- **Open Redirect 防护**：`middleware.ts` 中 `next` 参数校验必须以 `/` 开头且不含协议头
- **私有地址范围**：`domain-guard.ts` 覆盖 `::1`（IPv6 loopback）和 `169.254.x`（link-local）

---

## 17. 邮件与通知

### 17.1 架构

```
API 请求 → EMAIL_QUEUE.send(payload) → Consumer Worker → Resend API → 用户邮箱
API 请求 → NOTIFY_QUEUE.send(payload) → Consumer Worker → Slack/Discord/企业微信
```

### 17.2 Consumer Worker

统一消费者 Worker（`workers/consumer/`）处理两个队列：

| 队列 | 功能 | 实现文件 | 批量配置 |
| --- | --- | --- | --- |
| `email-queue` | 邮件发送 | `email.ts` | max_batch_size=10, max_batch_timeout=30s |
| `notify-queue` | Webhook 通知 | `notification.ts` | max_batch_size=10, max_batch_timeout=30s |

队列路由器（`index.ts`）根据 `batch.queue` 名称分发到对应处理器。

### 17.3 邮件模板

`email.ts` 根据 `type` 字段路由到对应 HTML 模板：

| 类型 | 触发场景 | 收件人 | 模板设计 |
| --- | --- | --- | --- |
| `inquiry-confirm` | 客户提交询价 | 客户邮箱 | 深色渐变 header + 白色卡片 + Inquiry ID 信息面板 |
| `comment-pending` | 客户提交评论 | 评论者邮箱 | 深色渐变 header + 白色卡片 + Comment ID 信息面板 |
| `email-verification` | 用户注册邮箱验证 | 注册邮箱 | 验证链接按钮 + 品牌色设计 |
| `password-reset` | 用户忘记密码重置 | 用户邮箱 | 重置链接按钮 + 安全提示 |

模板采用科技风设计：深色渐变（`#0f172a → #1e293b`）header + 白色卡片 + 圆角阴影 + 信息面板。

### 17.4 通知渠道

| 平台 | 格式 | 实现 |
| --- | --- | --- |
| Slack | Markdown（`*标题*\n内容`） | `slackPayload()` |
| Discord | Markdown（`**标题**\n内容`） | `discordPayload()` |
| 企业微信 | Markdown（`# 标题\n内容`） | `wecomPayload()` |

失败时自动重试（120 秒延迟），成功则 `msg.ack()`。

### 17.5 免费额度管理

- Resend 免费 3000 封/月（约 100 封/天）
- `email_daily_count` 表原子递增监控每日发送量
- `email_monthly_count` 视图按月聚合
- 接近上限时自动降级（仅记录日志，不发送）

---

## 18. SEO 与 OG

### 18.1 SEO 基础设施

| 功能 | 实现 | 说明 |
| --- | --- | --- |
| Sitemap | `@astrojs/sitemap` | 自动生成 `sitemap-index.xml`，排除 `/admin/` |
| Robots.txt | `astro-robots-txt` | 自动生成，禁止 `/admin/`、`/account/`、`/api/` |
| Canonical URL | `PublicLayout.astro` | 每个页面自动注入 `<link rel="canonical">` |
| OG 标签 | `PublicLayout.astro` | `og:title/description/image/url/type/site_name` |
| Twitter Card | `PublicLayout.astro` | `twitter:card/title/description/image`（summary_large_image） |
| OG 图片 | `/og.png` | SVG 动态生成（1200×630），深色科技风 |
| hreflang | Astro i18n 自动 | 多语言页面自动添加 |
| JSON-LD | `PublicLayout.astro` | Organization 结构化数据 |
| Meta Description | `BaseLayout.astro` | 每个页面自动注入 |

### 18.2 OG 图片生成

- 端点：`/og.png`（SSR 模式，`src/pages/og.png.ts`）
- 参数：`?title=` + `?subtitle=`
- 输出：1200×630 SVG，深色科技风渐变背景 + 白色文字
- `PublicLayout.astro` 自动拼接 URL：`/og.png?title=页面标题&subtitle=页面描述`
- 缓存：`Cache-Control: public, max-age=86400`

### 18.3 SEO 分析面板

后台 `/admin/seo` 提供四个子页面：

| 页面 | 路由 | 功能 |
| --- | --- | --- |
| 仪表盘 | `/admin/seo` | GSC 数据概览（点击量、展示量、CTR、平均排名、关键词数） |
| 关键词 | `/admin/seo/keywords` | 关键词排名追踪（排序、筛选、分页） |
| 内容 | `/admin/seo/content` | 页面表现分析（Top 10 页面） |
| 技术 | `/admin/seo/technical` | 技术健康检查 |

GSC 数据通过 `gsc-routes.ts` 同步，使用 JWT 认证（RS256）调用 Google Search Console API。

---

## 19. AI 内容生成

### 19.1 SEO 文章生成

- 集成 DeepSeek API（通过 OpenAI SDK 兼容接口）
- Agent 身份：资深 B2B 行业分析师（15 年经验）
- 使用 `response_format: { type: 'json_object' }` 结构化输出，彻底消除正则解析脆弱性
- 生成流程：
  1. 输入主题 + 主关键词 + 辅助关键词 + 语言 + 行业上下文
  2. AI 返回 JSON 格式文章（`title`、`metaDescription`、`bodyMd`、`tags`、`imagePrompt`）
  3. 质量评分（关键词密度、可读性、结构完整性）
  4. 自动写入 `cms_news` 表（`status='draft'`，`source='ai'`）
  5. 可选 AI 配图（通义万相 → R2，或 Unsplash → R2）

### 19.2 文章结构要求

```
- Introduction（150-200 词）：行业痛点或数据开篇，主关键词必须出现
- Trend Analysis 1（300-400 词）：深度分析 + 数据/案例，含辅助关键词
- Trend Analysis 2（300-400 词）：不同角度分析，含 LSI 关键词
- Solutions / Best Practices（300-400 词）：可操作建议
- Common Questions（200-300 词）：FAQ 格式
- Conclusion（150-200 词）：总结 + 自然 CTA
```

### 19.3 后台入口

- `/admin/ai/generate`：文章生成器 UI（`AIArticleGenerator.tsx`）
- 支持中英文生成
- 支持单篇生成 + 批量生成（最多 5 篇）
- 可指定行业上下文

### 19.4 AI 图片生成

`image-generator.ts` 支持两种图片源：

1. **通义万相**（`TONGYI_API_KEY`）：AI 文本生图，1024×1024
2. **Unsplash**（`UNSPLASH_ACCESS_KEY`）：搜索工业相关照片

生成的图片自动上传到 R2（`ai-generated/` 目录），返回 R2 公开 URL。

---

## 20. E2E 测试

### 20.1 配置

- 框架：Playwright 1.x
- 浏览器：Chromium（Desktop Chrome）
- 自动启动 dev server（`npm run dev`）
- CI 环境自动重试 2 次
- 完全并行执行

### 20.2 测试覆盖

`e2e/smoke.spec.ts` 包含 14 个冒烟测试：

| # | 测试名称 | 验证内容 |
| --- | --- | --- |
| 1 | homepage loads and has title | 标题包含 "B2B"，Header、Footer 可见 |
| 2 | homepage has OG meta tags | `og:title`、`og:image` 存在 |
| 3 | products page loads | h1 可见 |
| 4 | product detail page loads | `/products/pump-x100` h1 可见 |
| 5 | news page loads | h1 可见 |
| 6 | news detail page loads | `/news/iso-2026` h1 可见 |
| 7 | faq page loads | h1 可见 |
| 8 | about page loads | h1 可见 |
| 9 | inquiry page loads | h1 可见 |
| 10 | search page loads | h1 可见 |
| 11 | account login page loads | `/account/login` h1 可见 |
| 12 | admin login page loads | `/admin/login` h1 可见 |
| 13 | robots.txt is generated | 200 状态码，含 `User-agent` 和 `Disallow: /admin/` |
| 14 | sitemap is generated | `/sitemap-index.xml` 200 状态码 |

---

## 21. CI/CD 与部署

### 21.1 GitHub Actions 自动部署

项目已内置 GitHub Actions 工作流（`.github/workflows/deploy.yml`），push 到 `main` 分支自动触发：

```
git push → 导出 D1 内容 → Astro 构建 → Pagefind 索引 → 部署 Pages → 部署 Consumer Worker
```

**首次配置（一次性）**：在 GitHub 仓库 **Settings → Secrets and variables → Actions** 中添加 4 个 Secret：

| Secret 名称 | 说明 |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Cloudflare API 令牌（Workers 编辑权限） |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare 账户 ID |
| `CF_PROJECT_NAME` | Cloudflare Pages 项目名称 |
| `PUBLIC_SITE_URL` | 网站公开地址（如 `https://www.example.com`） |

配置完成后，每次 `git push` 到 `main` 分支即自动部署，也可在 Actions 页面手动触发。

### 21.2 手动部署

如需本地手动部署：

```bash
npm run deploy:all    # 一键部署 Pages + Consumer Worker
```

### 21.3 触发方式

| 触发方式 | 说明 |
|---|---|
| **Git push** | 推送到 `main` 分支自动触发 GitHub Actions |
| **手动触发** | GitHub Actions 页面 → Run workflow |
| **后台按钮** | 管理员点击"保存并重新部署"，调用 GitHub Repository Dispatch |
| **备选方案** | 当 `GITHUB_TOKEN` 未配置时，使用 Cloudflare Pages Deploy API |

### 21.4 部署脚本

| 命令 | 功能 |
|---|---|
| `npm run build:full` | `export-content` → `astro build` |
| `npm run build:with-search` | `build:full` → `pagefind` |
| `npm run deploy` | `build:full` → `wrangler pages deploy` |
| `npm run deploy:consumer` | 部署 Consumer Worker |
| `npm run deploy:all` | `deploy` + `deploy:consumer` 一键全部 |

---

## 22. 环境变量

所有敏感信息通过 Cloudflare Pages 环境变量与 GitHub Secrets 存储，本地开发使用 `.dev.vars`（已加入 `.gitignore`）。

### 22.1 必需变量

| 变量名 | 用途 | 示例值 |
| --- | --- | --- |
| `PUBLIC_SITE_URL` | 站点公开 URL（驱动 sitemap/canonical/OG/CORS） | `https://example.com` |
| `BETTER_AUTH_SECRET` | 认证签名密钥（至少 32 字符随机字符串） | `change-me-to-random-32-chars` |

### 22.2 邮件变量

| 变量名 | 用途 |
| --- | --- |
| `RESEND_API_KEY` | Resend API 密钥 |
| `RESEND_DOMAIN` | Resend 发件域名 |

### 22.3 安全变量

| 变量名 | 用途 |
| --- | --- |
| `TURNSTILE_SITE_KEY` | Turnstile 站点密钥（前端） |
| `TURNSTILE_SECRET_KEY` | Turnstile 密钥（后端验证） |
| `AKISMET_API_KEY` | Akismet API 密钥（反垃圾） |
| `WEBHOOK_ENCRYPT_KEY` | Webhook URL 加密密钥（64 位 hex） |

### 22.4 部署变量

| 变量名 | 用途 |
| --- | --- |
| `GITHUB_TOKEN` | GitHub Personal Access Token（触发 Repository Dispatch） |
| `GITHUB_REPO` | 仓库全名（`owner/repo`） |
| `ACCOUNT_ID` | Cloudflare 账户 ID |
| `R2_PUBLIC_URL` | R2 公开域名（如 `https://media.example.com`） |
| `CLOUDFLARE_API_TOKEN` | Cloudflare API Token（部署用） |
| `CF_PROJECT_NAME` | Cloudflare Pages 项目名称 |

### 22.5 分析变量

| 变量名 | 用途 |
| --- | --- |
| `PUBLIC_GA4_ID` | Google Analytics 4 测量 ID（`G-XXXXXXXXXX`） |
| `PUBLIC_CLARITY_ID` | Microsoft Clarity 项目 ID |

### 22.6 AI 变量

| 变量名 | 用途 |
| --- | --- |
| `DEEPSEEK_API_KEY` | DeepSeek API 密钥 |
| `DEEPSEEK_BASE_URL` | DeepSeek API 地址（默认 `https://api.deepseek.com/v1`） |
| `TONGYI_API_KEY` | 通义万相 API 密钥（AI 图片生成） |
| `UNSPLASH_ACCESS_KEY` | Unsplash API 密钥（备选图片源） |

### 22.7 GSC 变量

| 变量名 | 用途 |
| --- | --- |
| `GSC_CLIENT_EMAIL` | Google Service Account 邮箱 |
| `GSC_PRIVATE_KEY` | Google Service Account 私钥（PEM 格式） |
| `GSC_SITE_URL` | GSC 站点 URL（如 `sc-domain:example.com`） |

---

## 23. 免费计划限额

| 服务 | 免费额度 | 本项目预估用量 | 是否够用 |
| --- | --- | --- | --- |
| Cloudflare Pages | 500 次构建/月 | 10-30 次（按需部署） | ✅ 充裕 |
| Cloudflare Workers | 10 万次请求/天 | 约 500-2000 次（API 调用） | ✅ 充裕 |
| D1 | 5 GB 存储，500 万行读取/天 | 约 1000-5000 行读取 | ✅ 充裕 |
| R2 | 10 GB 存储，A 类 100 万次/月 | 约 100-500 次上传 | ✅ 充裕 |
| KV | 10 万次读取/天，1000 次写入/天 | 约 100-500 次读取 | ✅ 充裕 |
| Queues | 10 万次操作/天 | 约 10-50 次 | ✅ 充裕 |
| Resend | 3000 封/月（约 100 封/天） | 约 10-50 封/天 | ✅ 充裕 |
| Turnstile | 100 万次验证/月 | 约 1000-5000 次 | ✅ 充裕 |
| Akismet | 免费（非商业） | 约 10-50 次检测/天 | ✅ 充裕 |
| DeepSeek | 按量付费（约 ¥0.001/1K tokens） | 约 ¥0.1-1/月 | ✅ 极低 |
| GA4 | 免费 | — | ✅ |
| Clarity | 免费 | — | ✅ |

**结论**：所有服务在 Cloudflare 免费计划内运行，月费 $0。唯一可能产生费用的是 DeepSeek API（AI 文章生成），但用量极低（约 ¥0.1-1/月）。

---

## 附录 A：常用命令速查

```bash
# 开发
npm run dev                          # 启动开发服务器
npm run setup                        # 一键初始化项目
npm run export-content               # 导出 D1 内容为 JSON
npm run db:migrate:local             # 本地数据库迁移
npm run db:migrate:remote            # 远程数据库迁移

# 构建
npm run build:full                   # 导出 + 构建
npm run build:with-search            # 导出 + 构建 + Pagefind 索引

# 部署
npm run deploy:all                   # 一键部署 Pages + Consumer Worker
npm run deploy:ci                    # CI 环境一键部署（node scripts/deploy.mjs）

# 测试
npm test                             # 运行 E2E 测试
npm run test:ui                      # Playwright UI 模式
```

## 附录 B：Cloudflare 资源绑定清单

| 绑定名称 | 类型 | 用途 | 配置位置 |
| --- | --- | --- | --- |
| `DB` | D1 Database | 主数据库 | `wrangler.toml` `[[d1_databases]]` |
| `KV` | KV Namespace | 配置缓存 | `wrangler.toml` `[[kv_namespaces]]` |
| `R2` | R2 Bucket | 媒体存储 | `wrangler.toml` `[[r2_buckets]]` |
| `EMAIL_QUEUE` | Queue | 邮件异步任务 | `wrangler.toml` `[[queues.producers]]` |
| `NOTIFY_QUEUE` | Queue | 通知异步任务 | `wrangler.toml` `[[queues.producers]]` |

## 附录 C：技术债务与未来规划

| 项目 | 优先级 | 说明 |
| --- | --- | --- |
| 单元测试 | 中 | 当前仅有 E2E 冒烟测试，缺少 Vitest 单元测试 |
| 图片优化 | 中 | 可集成 Cloudflare Images 或 Sharp 构建时优化 |
| 邮件模板扩展 | 低 | 增加更多邮件类型（报价单、发货通知等） |
| 第三方登录 | 低 | Google / GitHub OAuth 登录 |
| 多站点支持 | 低 | 一套代码支持多个独立站 |
| PWA | 低 | Service Worker + Manifest 离线支持 |

> **已修复**（v3.6.1）：
> - 语言切换模态弹窗：🌐 地球图标 + 当前语言按钮 → 居中模态窗展示全部支持语言（P1-M8）
> - 移动端侧边栏抽屉重构：✕ 关闭按钮 + 顶部语言切换 + 底部 Login/Inquire 按钮
> - 语言配置独立：src/i18n/config.ts 纯配置文件，新增语言只需修改此文件
> - 修复 content-export.json 缺失 certifications/cases 字段导致构建失败
>
> **已修复**（v3.6.0）：
> - 询盘采购字段扩展：MOQ/目标价/交付期/目的港/行业/OEM/FOB/付款方式（P1-M1）
> - 询盘成功页后续指引：注册追踪/WhatsApp/我的账户（P1-M4）
> - 产品图片画廊：gallery_images + lightbox 灯箱（P1-M5）
> - 产品文档下载：documents JSON + 下载区块（P1-M6）
> - 首页信任建设：公司数据/客户logo/认证墙/案例（P1-M7）
> - 双维度速率限制：IP + email 双重限流（P1-M12）
> - WhatsApp 在线咨询：全站浮动按钮 + 号码配置（P2-F1 + P2-F11）
> - 询盘对话与报价：客户门户对话区 + 管理员上传报价 PDF（P2-F2）
>
> **已修复**（v3.5.0）：
> - 询盘附件上传：R2 存储 + 前端拖拽上传 UI（P1-M2）
> - 国家下拉：ISO 3166-1 标准国家列表 select 组件（P1-M3）
> - 语言切换 UI：Header 中英文一键切换按钮（P1-M8）
> - 蜜罐加固：3 个分散蜜罐字段 + 不同 label/name 防机器人（P1-M9）
> - 忘记密码：邮箱验证码重置密码全流程（P0-M10）
> - 邮箱验证：Better Auth 邮箱验证 + 邮件模板（P0-M11）
> - 询盘表单预填：已登录用户自动填充姓名/邮箱/公司（P1-S3）
> - 跨设备篮子同步：D1 `user_basket` 表 + 登录时合并 localStorage（P1-S4）
>
> **已修复**（v3.4.3）：
> - XSS 净化：DOMPurify + 增强正则双层防御
> - SQL 注入：表名通过 `TABLE_BY_COLLECTION` 映射表收口
> - 版本恢复：同步重渲染 body_html + 恢复 frontmatter 字段
> - Webhook Secret：HMAC-SHA256 哈希存储
> - 审计日志：SHA-256 hash-chain 完整性保护
> - Open Redirect：`next` 参数严格校验
> - AI 解析：JSON mode 结构化输出替代正则切割
> - 私有地址范围：补全 `::1` 和 `169.254.x`
> - CMS buildBindings：补全 `status` 字段

---

> **版本历史**：
> - v3.6.1（2026-05-11）：语言切换模态弹窗重构（🌐 地球图标 + 当前语言按钮 → 居中模态窗展示全部支持语言，PC 工具栏 + 移动端侧边栏共用 LanguageModal.tsx 组件，语言列表从 src/i18n/config.ts 纯配置文件读取），移动端侧边栏抽屉重构（✕ 关闭按钮 + 顶部语言切换 + 底部 Login/Inquire 按钮），修复 content-export.json 缺失字段构建错误
> - v3.6.0（2026-05-11）：审计报告 P1/P2 功能落地（采购字段扩展、成功页指引、产品画廊、文档下载、首页信任建设、双维度限流、WhatsApp 按钮、询盘对话与报价附件）
> - v3.5.0（2026-05-10）：审计报告 P1 功能落地（询盘附件上传 R2、ISO 3166-1 国家下拉、语言切换 UI、多蜜罐加固、忘记密码、邮箱验证、表单预填、跨设备篮子同步）
> - v3.4.3（2026-05-10）：安全审计修复（DOMPurify XSS 净化、SQL 注入映射表收口、Webhook Secret 哈希、审计日志 hash-chain、Open Redirect 防护、AI JSON mode 输出、版本恢复完整化、私有地址范围补全、CMS status 字段补全）
> - v3.4.2（2026-05-10）：CI/CD 简化（GitHub Actions 自动部署、一键部署脚本、项目初始化脚本），README 更新
> - v3.4.1（2026-05-10）：移除全站面包屑导航，精简页面布局；README 更新至 v3.4.1
> - v3.4.0（2026-05-10）：审计报告优化（AI 路由鉴权加固、Admin session 缩短至 4h、Zod 导入统一、GSC 缓存、AI 批量并行、hreflang 标签），迁移文件合并，版本号 3.4
> - v3.3.2（2026-05-10）：移动端 Header 重构（汉堡菜单左置、Logo 居中、搜索+用户右置、动态图标切换），AWS 风格设计探索与回退，登录按钮 SVG 图标
> - v3.3.1（2026-05-10）：数据库合并（6 个迁移合并为 consolidated.sql），README 更新
> - v3.3.0（2026-05-10）：Phase 3 AI 功能落地（产品描述生成、询盘分类、多语言翻译、FAQ 生成、SEO 关键词建议），Phase 2 管理仪表盘 + OG 图片生成 + 域名分离 WAF + 审计异步写入 + 统一 Consumer Worker + 产品客户端筛选 + D1 写入监控，Phase 0 安全加固（Session 撤销、XSS 防护、密码哈希、Cron 认证、中间件去重、询盘事务）
> - v3.2.0（2026-05-10）：Phase 1 功能落地（询盘内部备注系统、客户询盘详情页、报价就绪邮件模板、产品规格参数），Phase 0 安全修复
> - v3.1.0（2026-05-10）：README 全面更新，新增项目概述、技术选型总览、系统架构图、数据库设计、CI/CD 部署等完整章节，附录含常用命令速查与资源绑定清单
> - v3.0（2026-05-10）：全功能落地，前台 SSG + 客户门户 + 管理后台 + 安全防护 + 异步通知全链路打通
> - v0.2.0（初始）：基础 Astro + Cloudflare 架构搭建