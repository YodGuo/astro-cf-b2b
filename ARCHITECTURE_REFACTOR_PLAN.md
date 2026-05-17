# 架构重构方案 · v3.7 → v4.0

- **目标**：在不破坏现有功能与零月费部署模型的前提下，把代码组织从「按文件类型铺平」改造为「按业务领域分片」，建立清晰的分层和扩展点，让后续每个新功能落点明确、改动可预测。
- **原则**：增量重构、每阶段可独立合并、不引入新框架、保持运行时栈不变（Astro 6 + Hono + Cloudflare D1/R2/KV/Queues）。
- **非目标**：本次不替换 Astro/Hono/Better Auth；不引入 Prisma/Drizzle（D1 直连 + 自建仓储层即可）；不改变 SSG + SSR 渲染策略。

---

## 1. 现状诊断

### 1.1 结构性问题
| # | 现象 | 影响 |
|---|---|---|
| 1 | `src/lib/` 平铺 30+ 文件（routes / schemas / 业务 / 基础设施混杂） | 没有领域边界，新人难以定位；命名空间污染 |
| 2 | `*-routes.ts` 同时承担 HTTP / SQL / 审计 / Zod 校验 | 单文件超过千行，无法单元测试，复用基本靠复制 |
| 3 | `pages/admin/<feature>/` × `lib/<feature>-routes.ts` × `components/admin/<Feature>*.tsx` 三处并行 | 新增一个功能改 3-4 处文件且容易漂移 |
| 4 | `workers/consumer`、`workers/consumers`、`workers/notify-consumer` 三个目录并存 | canonical 不清，部署口与 README 描述不一致 |
| 5 | 站点设置 D1 + KV + JSON 三源，调用方各自感知 | 任何缓存策略调整需要在多处同步 |
| 6 | Astro middleware 与 Hono `requireAdmin()` 双层鉴权，逻辑各写一份 | 角色变更需要双改，存在漂移风险 |
| 7 | `migrations/` 同时存在 `0001~0008.sql` 与 `consolidated.sql` | 真实源不明，回滚 / 新环境初始化路径不唯一 |
| 8 | 审计 / 邮件 / 通知由路由手工调用 | 容易遗漏，操作类型扩展时要全量回归 |
| 9 | 仅 CMS 用了字段描述符 + Zod 声明式建模 | 询盘 / 评论 / 用户等都是命令式 SQL，复用度低 |
| 10 | 无 Vitest 单元测试层（README 附录 C 自陈） | 任何重构都依赖手测，回归成本高 |

### 1.2 已经做对的地方（保留）
- 渲染策略明确（前台 SSG / 后台 SSR / API Hono）
- 队列 + Consumer 解耦异步任务
- CMS 的字段描述符（`cms-schemas.ts`）是声明式建模的好雏形
- `domain-guard` / `audit` / `sanitize` / `security` 等已抽出独立模块
- Cloudflare 绑定全部走 `Env` 接口（`env.d.ts`），不依赖魔法字符串

---

## 2. 目标架构

### 2.1 顶层布局
```
src/
├── core/                       # 共享内核：跨领域基础设施
│   ├── db/                     # D1 客户端、查询助手、事务包装、类型导出
│   ├── auth/                   # Better Auth 工厂 + 统一会话取用 + 角色权限矩阵
│   ├── cache/                  # KV 抽象（get/set/invalidate + TTL 策略）
│   ├── queue/                  # EMAIL_QUEUE / NOTIFY_QUEUE 类型化生产者
│   ├── storage/                # R2 客户端 + 上传/签名 URL 助手
│   ├── http/                   # Hono 工厂、错误中间件、统一响应/分页/CORS
│   ├── errors/                 # AppError 体系（HTTP code 自动映射）
│   ├── logger/                 # 结构化日志（Workers 友好）
│   ├── events/                 # 域内事件总线（同步派发，订阅者注册）
│   ├── config/                 # 站点设置统一服务（D1↔KV↔JSON 在此收口）
│   ├── validation/             # Zod 公共 schema、字段描述符基类
│   ├── audit/                  # 审计写入服务 + 事件订阅
│   └── types/                  # 全局共享类型（User、Role、Locale...）
│
├── features/                   # 按业务领域切片
│   ├── cms/                    # 内容模型引擎（products / news / faq / cert / case 注册到这里）
│   │   ├── routes.ts
│   │   ├── service.ts
│   │   ├── repository.ts
│   │   ├── schemas.ts          # 字段描述符 + Zod
│   │   ├── collections/        # 每个集合的声明式定义
│   │   │   ├── products.ts
│   │   │   ├── news.ts
│   │   │   ├── faq.ts
│   │   │   ├── certifications.ts
│   │   │   └── cases.ts
│   │   └── engine.ts           # 注册中心：CRUD/导出/审计/版本统一从这里走
│   ├── inquiry/
│   │   ├── routes.ts
│   │   ├── service.ts          # 业务流程：提交→反垃圾→事务写入→事件
│   │   ├── repository.ts       # SQL 全部下沉到这里
│   │   ├── schemas.ts
│   │   ├── events.ts           # inquiry.created / quoted / closed
│   │   └── attachments.ts      # 附件子模块（R2）
│   ├── comment/                # 同上骨架
│   ├── account/                # 客户门户（profile/password/messages/quotes）
│   ├── auth/                   # 登录/注册/重置密码/邮箱验证（包装 Better Auth）
│   ├── user/                   # 管理员用户 CRUD + 角色
│   ├── media/                  # R2 媒体库
│   ├── notification/           # 渠道配置 + Webhook 发送策略
│   ├── translation/            # i18n 翻译管理
│   ├── api-config/             # 第三方 API 密钥管理
│   ├── ai/                     # DeepSeek / 通义万相 / Unsplash 适配器 + 生成服务
│   ├── seo/                    # GSC 同步 + 关键词 / 页面分析
│   ├── settings/               # 站点设置 UI 路由（内核 core/config 是底座）
│   └── audit-log/              # 审计日志查询（写入在 core/audit）
│
├── ui/                         # 通用 UI 资产
│   ├── public/                 # 前台公共组件（原 components/public）
│   ├── admin/                  # 后台公共组件骨架（表格、表单、模态等）
│   ├── layouts/                # BaseLayout / PublicLayout / AdminLayout
│   └── styles/                 # global.css + 主题变量
│
├── pages/                      # Astro 文件路由（保持不变；内部 import 改为 @features/@core）
├── i18n/
├── content.config.ts
├── middleware.ts               # 仅做页面级会话注入与重定向，权限校验下沉
└── env.d.ts
```

### 2.2 分层契约（每个 feature 内部）
```
HTTP Route (Hono)                ← 仅做：参数解析、调用 service、序列化响应
   │
   ▼
Service (业务流程)               ← 仅做：编排、规则、事务、事件派发
   │
   ▼
Repository (数据访问)            ← 仅做：SQL、参数化绑定、行↔领域对象映射
   │
   ▼
D1 / R2 / KV / Queue
```

**铁律**：
- Route 不写 SQL；Service 不直接 `c.json()`；Repository 不感知 HTTP。
- 跨领域副作用（审计 / 邮件 / Webhook 通知）**必须**通过 `core/events` 派发，**不**在 Service 里直接调用 `audit.write()` / `EMAIL_QUEUE.send()`。
- 鉴权下沉到 `core/auth/policy.ts`，导出 `can(user, action, resource)` 单一入口；Astro middleware 与 Hono middleware 都调它。

### 2.3 关键抽象

#### 2.3.1 ConfigService（统一站点设置）
```ts
// core/config/index.ts
class ConfigService {
  get<T>(key: SettingKey): Promise<T>     // KV → D1 fallback
  set<T>(key: SettingKey, value: T): Promise<void>  // D1 写 + KV 失效
  exportSnapshot(): Promise<SettingsSnapshot>       // 构建期导出 JSON
}
```
> 所有调用方只看到一个 `ConfigService`，三源细节封装在内部。`content-export.json` 与 `KV` 之间的同步逻辑收敛到这里。

#### 2.3.2 EventBus（同步、Workers 友好）
```ts
// core/events/index.ts
bus.on('inquiry.created', (e) => audit.record(e))
bus.on('inquiry.created', (e) => notify.dispatch(e))
bus.on('inquiry.created', (e) => email.enqueueConfirm(e))
bus.emit('inquiry.created', { inquiryId, customerEmail, ... })
```
> 订阅在应用启动时统一注册（`src/core/bootstrap.ts`），路由层零感知。新功能只需新增订阅，不必侵入既有业务。

#### 2.3.3 CMS Engine（声明式内容类型）
```ts
// features/cms/engine.ts
registerCollection({
  name: 'products',
  fields: [
    { name: 'title', type: 'string', required: true },
    { name: 'gallery_images', type: 'image[]' },
    { name: 'specs', type: 'json' },
  ],
  publishable: true,
  versioned: true,
  exportTo: ['content-export.json:products'],
})
```
> 新增内容类型（例如「下载中心」「行业方案」）只写一个声明文件，CRUD / 表单 / 列表 / 版本 / 导出全部自动获得。

#### 2.3.4 Policy 矩阵（角色权限单一事实源）
```ts
// core/auth/policy.ts
const POLICY = {
  'cms.products.write': ['admin', 'editor'],
  'inquiry.update': ['admin', 'operator'],
  'user.delete': ['admin'],
  'account.inquiry.read': (user, resource) => resource.userId === user.id,
}
```

#### 2.3.5 Repository 基类
```ts
abstract class Repository<T> {
  protected abstract table: string
  protected abstract mapRow(row: any): T
  async findById(id: string): Promise<T | null>
  async paginate(opts: PaginateOpts): Promise<Page<T>>
  // 子类只写领域特定查询
}
```

---

## 3. 迁移路线图

> 每个阶段都是一个可独立审阅 / 合并的 PR；任何阶段失败可以单独回退；不存在「all-or-nothing」的大爆炸切换。

### 阶段 0 · 基础设施铺垫（1-2 天）
- [ ] `tsconfig.json` 加入 path alias：`@core/*`、`@features/*`、`@ui/*`
- [ ] 建立 `src/core/` 空骨架（`errors.ts`、`logger.ts`、`http.ts`）
- [ ] 引入 Vitest（dev 依赖）+ `npm run test:unit`
- [ ] 写 1-2 个示例单测（如 `markdown.ts`、`countries.ts`）证明链路通
- [ ] 清理 `workers/` 下三个目录：保留 `workers/consumer`，删除/归档另外两个；同步更新 `wrangler.toml`

**风险**：低。**回退**：删 path alias、删 `core/` 目录即可。

### 阶段 1 · 数据访问下沉（3-5 天）
- [ ] 为每个 `*-routes.ts` 抽出对应的 `<feature>-repository.ts`（仍放在 `src/lib/`）
- [ ] 路由内所有 `db.prepare(...)` 替换为 `repo.xxx()` 调用
- [ ] Repository 100% 参数化查询，禁止字符串拼接表名（沿用 `TABLE_BY_COLLECTION` 模式扩展到所有表）
- [ ] 给 Repository 加单元测试（在 miniflare 或 better-sqlite3 in-memory 上跑）

**收益**：路由瘦身一半；后续重构 schema 时只看 repository。

### 阶段 2 · 服务层抽出（3-5 天）
- [ ] 每个 `*-routes.ts` 拆分出 `<feature>-service.ts`
- [ ] 业务规则、事务、外部 API 调用全部进 service
- [ ] 路由只剩：参数解析 → 调 service → 响应序列化
- [ ] 引入 `AppError` 体系 + Hono 全局错误中间件（消除散落的 `c.json({error}, 400)`）

### 阶段 3 · 事件总线 + 横切关注点（2-3 天）
- [ ] 建立 `core/events`
- [ ] 审计写入、邮件入队、Webhook 通知改为 **事件订阅** 触发
- [ ] 路由 / service 不再手工调用 `audit.write()` 与 `*_QUEUE.send()`
- [ ] 在 `src/core/bootstrap.ts` 集中注册订阅
- [ ] 单测覆盖：发布 `inquiry.created` → 三个订阅者都被调用

**收益**：新增「Discord 通知」「短信通知」只写订阅者；新增审计类型只在订阅里加分支。

### 阶段 4 · ConfigService 统一（2-3 天）
- [ ] 实现 `core/config`：D1 ↔ KV 透明降级 + 失效
- [ ] 全站把 `settings.ts` / `loadFromKV` / `content-export.json` 的直接读全部改走 ConfigService
- [ ] 构建期 `export-content.mjs` 改为调用 `ConfigService.exportSnapshot()`

### 阶段 5 · 鉴权统一（2-3 天）
- [ ] `core/auth/policy.ts` 落地角色权限矩阵
- [ ] Astro middleware 与 Hono `requireAdmin()` / `accountApp auth gate` 内部都调 `can(...)`
- [ ] 删除三处副本规则，保留薄包装

### 阶段 6 · 目录迁移到 features/（4-6 天，分两批）
> **必须在阶段 1-5 完成后**，因为这一步只是「换路径 + 改 import」，业务逻辑已经按层切分好。

第一批（边界清晰）：
- [ ] `inquiry/`、`comment/`、`media/`、`audit-log/`

第二批（依赖较多）：
- [ ] `cms/`、`account/`、`user/`、`notification/`、`translation/`、`api-config/`、`ai/`、`seo/`、`auth/`、`settings/`

后台 React 组件同步迁入对应 `features/<x>/admin/` 子目录（或保留 `ui/admin/` 通用组件）。

### 阶段 7 · CMS Engine 泛化（3-4 天）
- [ ] 把 `cms-schemas.ts` 的字段描述符抽成 `core/validation` 基类
- [ ] CRUD 路由改为引擎驱动，按 collection 注册
- [ ] 新增 collection 用声明文件实验：例如 `downloads`（下载中心）或 `industries`（行业方案）
- [ ] 导出脚本 `export-content.mjs` 改为遍历注册表

### 阶段 8 · 测试加固（持续）
- [ ] Vitest 覆盖每个 Repository + Service（目标 60%+ 行覆盖）
- [ ] Playwright 现有 14 个 smoke 保留；增加：询盘提交、登录、CMS 发布三条关键路径
- [ ] CI 把 `npm run test:unit` 加入 GitHub Actions

### 阶段 9 · 文档与扩展样例（1-2 天）
- [ ] `docs/architecture.md`：本计划落地后的最终态
- [ ] `docs/adding-a-feature.md`：手把手示范新增一个领域（含 routes/service/repository/schema/events/admin UI 全套）
- [ ] `docs/adding-a-cms-collection.md`：新增内容类型的最小步骤
- [ ] `docs/adr/`：把关键决策记成 ADR（事件总线、Repository、Policy 矩阵）

---

## 4. 跨阶段一致性整改（穿插进行）

| 项目 | 处理方式 |
|---|---|
| 迁移文件 vs consolidated.sql | 保留单文件迁移序列为事实源，`consolidated.sql` 改为构建产物（脚本生成），并在 README 标注「不要手改」 |
| `workers/consumer*` 三目录 | 保留 `consumer/`，归档另外两个；增加 `workers/README.md` 标注 canonical |
| 中间件 `requireAdmin` 路径 | 现在在 `lib/middleware/requireAdmin.ts`，迁到 `core/auth/middleware.ts` |
| 客户端组件 `useMedia.ts` 放在 `components/admin/` | 迁到 `features/media/hooks.ts` |
| `revision-routes.ts` / `dashboard-routes.ts` / `webhook-routes.ts` 三个未在 README 出现 | 列入审计清单，确认是新功能还是遗留 |
| Path alias 替换 | 用 codemod 或 `tsc --noEmit` 渐进推进，每个 PR 只换一个 feature |

---

## 5. 扩展场景验证（确认架构能撑住）

| 假想需求 | 落点 | 改动范围 |
|---|---|---|
| 新增「Discord 通知」 | `features/notification/channels/discord.ts` + 订阅 `inquiry.created` | 单文件新增，零侵入 |
| 新增内容类型「行业方案」 | `features/cms/collections/industries.ts` 一个声明文件 | 自动获得 CRUD / 列表 / 详情 / 导出 |
| 新增「报价单 PDF 模板」 | `features/inquiry/quote-pdf.ts` + 订阅 `inquiry.quoted` 事件 | 业务零侵入 |
| 接入「Anthropic Claude 替换 DeepSeek」 | `features/ai/providers/anthropic.ts` 实现统一接口 | 切换走配置 |
| 增加客户审批工作流 | `features/inquiry/workflow.ts` + 订阅状态变更事件 | 业务逻辑收敛在一处 |
| 多站点支持 | `core/config` 增加 `siteId` 维度，Repository 基类带 `siteId` 过滤 | 改动收敛在 core，feature 几乎无感 |

---

## 6. 风险与缓解

| 风险 | 影响 | 缓解 |
|---|---|---|
| 重构期与产品迭代冲突 | 高 | 每阶段 ≤ 1 周；功能开发可在同分支并行（routes 接口保持兼容） |
| 路由迁移导致 Cloudflare URL 行为变化 | 中 | `pages/api/[...route].ts` 入口不动，内部只换 import |
| 事件总线在 Workers 同进程内 OK，跨实例失败 | 低 | 显式说明是「进程内事件」；跨实例仍走 Queue |
| 单测引入 better-sqlite3 与 D1 行为差异 | 中 | 关键 Repository 加 miniflare 集成测试兜底 |
| Path alias 一次性大改容易冲突 | 中 | 每个 PR 限定一个 feature，自动化 codemod |

---

## 7. 验收标准（v4.0 完成时）

- [ ] `src/lib/` 不再存在；所有代码归属 `core/` 或 `features/<x>/`
- [ ] 任意 Hono 路由文件 < 200 行，无直接 SQL
- [ ] 任意 Service 文件可被 Vitest 在 5ms 内构造并运行
- [ ] 新增一个内容类型 ≤ 30 行声明代码
- [ ] 新增一个通知渠道 ≤ 1 个文件
- [ ] `npm run test:unit` 行覆盖 ≥ 60%
- [ ] `docs/` 完整覆盖：架构总览、新增功能、新增内容类型、ADR
- [ ] CI 通过：unit + e2e + build + deploy 全链路

---

## 8. 推进建议

- 阶段 0-3 是「拿到 80% 收益」的关键，约 2 周；建议先合并这部分再决定是否继续 6-9
- 阶段 6（目录迁移）单纯是 import 改名，可以等团队对新分层熟悉之后再做
- 阶段 7（CMS Engine 泛化）属于增益型，不阻塞其他重构
- 阶段 8（测试）建议从阶段 1 起就同步补，越往后越难补
