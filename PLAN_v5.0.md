# B2B 独立站 v5.0 演进方案 · 深化询盘漏斗 + 客户运营

- **版本**：v5.0（v3.6.1 → v5.0，6 个月）
- **方向**：不做在线交易，不做 SaaS 多租户；把"询盘 → 报价 → 跟进 → 复购"的整条漏斗做深做透
- **北极星指标**：每月高质量询盘数（Lead Score ≥ 60） + 询盘→报价转化率 + 报价→订单确认率
- **关系**：本 plan 与 [`ARCHITECTURE_REFACTOR_PLAN.md`](./ARCHITECTURE_REFACTOR_PLAN.md)（v4.0 9 阶段架构重构）**并行执行**。v4.0 是底座，v5.0 在底座上叠加产品演进 + 增量基础设施。
- **运行时栈**：保持 Astro 6 + Hono + Cloudflare D1/R2/KV/Queues + Better Auth，零月费部署模型不变

---

## 目录

1. [战略与边界](#1-战略与边界)
2. [现状缺口（产品视角）](#2-现状缺口产品视角)
3. [v5.0 架构增量（叠加在 v4.0 之上）](#3-v50-架构增量叠加在-v40-之上)
4. [产品功能路线图 · 16 个模块](#4-产品功能路线图--16-个模块)
5. [数据模型新增](#5-数据模型新增)
6. [6 个月时间轴](#6-6-个月时间轴)
7. [度量体系（KPI / OKR）](#7-度量体系kpi--okr)
8. [测试与质量保障](#8-测试与质量保障)
9. [运维与可观测性](#9-运维与可观测性)
10. [商业化与成本](#10-商业化与成本)
11. [风险与缓解](#11-风险与缓解)
12. [验收标准](#12-验收标准)

---

## 1. 战略与边界

### 1.1 战略主张
B2B 外贸独立站的真正护城河，不在"前台多漂亮"，而在**询盘提交之后的每一步**：

| 漏斗节点 | 当前能力 | v5.0 目标 |
|---|---|---|
| 访客 → 提交询盘 | 静态表单、Turnstile、蜜罐 | 多步骤、智能预填、表单分析、Exit-intent、对比购物车 |
| 询盘 → 销售响应 | 邮件通知、后台列表 | SLA 看板、自动分配、Lead Scoring、AI 邮件助手 |
| 询盘 → 报价 | 后台备注（自由文本） | **正式报价单系统**（行项目、PDF、客户门户查看、版本） |
| 报价 → 确认 | 无系统支撑 | 自动跟进邮件、确认/拒绝按钮、二次报价 |
| 老客户复购 | 无 | CRM-Lite + EDM 自动化 + 客户画像 |

### 1.2 明确不做（边界）
- 在线支付 / 购物车结账 / 库存系统 → B2B 外贸成交本质是合同制
- 多租户 SaaS → 工作量黑洞，且会拖慢主业务
- 移动 App → 已有 PWA 能力，不重复造轮子
- ERP / 财务系统集成 → 留接口（Webhook）但不实现

### 1.3 与 v4.0 架构重构的关系
- v4.0 提供 `core/` + `features/` 三层分层，是 v5.0 所有新模块的落地骨架
- v5.0 的每个新功能都会落在 `features/<x>/` 下，**自动复用** v4.0 的 EventBus / ConfigService / Policy / Repository 基类
- 时间上**前 4 周以 v4.0 阶段 0-3 为主**，第 5 周起 v5.0 业务模块开始与 v4.0 阶段 4-9 并行

---

## 2. 现状缺口（产品视角）

### 2.1 漏斗黑洞
- **询盘提交后→黑盒**：没有 SLA 提醒、没有自动分配、没有逾期告警
- **报价靠 Excel/邮件来回**：版本散落、客户体验差、无法统计转化
- **客户=邮箱**：没有公司档案、行业、标签、活动时间线、生命周期阶段
- **EDM 缺失**：无法主动触达老客户、无自动化场景、无退订管理

### 2.2 数据黑洞
- 仪表盘只有总量统计，没有**漏斗**（每一步流失率）
- 没有 A/B 实验框架（任何 UI 改动靠拍脑袋）
- 业务事件没有结构化埋点（产品被询几次、Hero 点击率等都查不到）

### 2.3 体验黑洞
- 联系入口只有"询价表单"一种，错过 WhatsApp / Live Chat 这种即时入口的潜在订单
- 没有产品对比 / 收藏 / 批量询价（B2B 客户经常一次问 5-10 个 SKU）
- Exit-intent / 退出意图捕捉为零

### 2.4 销售工具黑洞
- 销售没有"今日任务"视图
- 没有跟进提醒（30 天未联系自动弹）
- 没有 AI 邮件助手（每封跟进邮件从零写）

---

## 3. v5.0 架构增量（叠加在 v4.0 之上）

> v4.0 的 `core/` + `features/` 结构详见 [ARCHITECTURE_REFACTOR_PLAN.md §2](./ARCHITECTURE_REFACTOR_PLAN.md)。这里只列 v5.0 **新加**的内核能力和领域切片。

### 3.1 新增 core/ 内核

```
src/core/
├── observability/              # 【新】可观测性
│   ├── logger.ts               # 结构化日志（JSON line）
│   ├── metrics.ts              # 业务指标埋点（KV 计数器 + 聚合）
│   ├── tracer.ts               # 请求级 trace id 串联
│   └── sentry.ts               # Sentry Workers SDK 包装
│
├── feature-flags/              # 【新】特性开关
│   ├── client.ts               # 边缘读取（KV 缓存）
│   ├── evaluator.ts            # boolean / percentage / multivariate
│   ├── admin-api.ts            # 后台增删改
│   └── component.tsx           # <Feature flag="..."> 包装组件
│
├── scheduler/                  # 【新】定时任务集中注册
│   ├── registry.ts             # 所有 cron 在此声明
│   └── handlers/               # 每个任务一个文件
│       ├── sla-check.ts        # 每日询盘 SLA 巡检
│       ├── weekly-report.ts    # 每周 KPI 周报
│       ├── gsc-sync.ts         # GSC 数据同步
│       ├── edm-tick.ts         # EDM 自动化触发器
│       └── metric-rollup.ts    # KV → D1 指标聚合
│
├── api-client/                 # 【新】类型化 HTTP 客户端
│   └── index.ts                # 基于 Hono Client，前后端共享类型
│
├── ab-testing/                 # 【新】A/B 实验
│   ├── assignment.ts           # 用户分组逻辑（基于 cookie / userId 哈希）
│   ├── tracker.ts              # 实验事件埋点
│   └── component.tsx           # <Experiment id="..." variants={...} />
│
└── i18n-runtime/               # 【新】运行时多语言加强
    ├── currency.ts             # USD / EUR / CNY / JPY 转换 + 显示
    ├── units.ts                # kg/lb, cm/in, °C/°F
    └── incoterms.ts            # FOB / CIF / DDP / EXW 选择器
```

### 3.2 新增 features/ 领域

```
src/features/
├── crm/                        # 【新】CRM-Lite
│   ├── routes.ts
│   ├── service.ts
│   ├── repository.ts
│   ├── schemas.ts
│   ├── lead-scoring.ts         # 规则引擎
│   ├── timeline.ts             # 活动时间线聚合
│   ├── tasks.ts                # 跟进任务
│   └── admin/                  # 后台 UI 组件
│
├── quote/                      # 【新】报价单系统
│   ├── routes.ts
│   ├── service.ts
│   ├── repository.ts
│   ├── pdf.ts                  # PDF 渲染（jspdf / 模板）
│   ├── events.ts               # quote.created/sent/confirmed/rejected
│   └── admin/
│
├── edm/                        # 【新】邮件营销自动化
│   ├── routes.ts
│   ├── service.ts
│   ├── repository.ts
│   ├── templates/              # 邮件模板
│   ├── automations/            # 自动化场景
│   │   ├── inquiry-followup.ts
│   │   ├── quote-followup.ts
│   │   ├── reactivation.ts     # 30 天未联系
│   │   └── newproduct.ts
│   ├── compliance.ts           # 退订 / SPF / DKIM 校验
│   └── admin/
│
├── analytics/                  # 【新】业务数据看板（区别于 SEO/GA4）
│   ├── routes.ts
│   ├── funnel.ts               # 漏斗计算
│   ├── product-heat.ts         # 产品热度
│   └── admin/
│
└── livechat/                   # 【新】联系入口集成
    ├── widget.tsx              # WhatsApp / Email / 在线客服悬浮按钮
    ├── routes.ts               # 接受消息（如果用自建 chat）
    └── providers/              # WhatsApp Cloud API / Tawk.to 适配器
```

### 3.3 设计系统抽取
- 在 `src/ui/admin/` 下沉淀通用组件：`<DataTable>`, `<FormBuilder>`, `<Modal>`, `<Stepper>`, `<FilterBar>`, `<EmptyState>`, `<KPIcard>`, `<FunnelChart>`, `<Timeline>`
- 现有 15+ 后台组件大量重复表格/表单/分页逻辑，抽取后**新功能页面工作量减半**
- 设计令牌（颜色/间距/字体/阴影）从 Tailwind config 提取到 `@theme` 单一源，配合后台 ThemeSwitcher

### 3.4 关键架构原则补充
1. **所有业务事件都走 EventBus**（v4.0 已建立）：`inquiry.created` / `quote.sent` / `customer.engaged` 等成为系统主干，CRM 时间线、Lead Scoring、EDM 触发都订阅它们
2. **所有外部 API 调用都经过 ApiConfigManager**：DeepSeek / Resend / WhatsApp / Akismet 统一在 `features/api-config/` 配置，便于切换和限流
3. **所有定时任务都在 `core/scheduler/registry.ts`**：禁止散落 cron，便于审计和测试
4. **写入路径事件驱动，读取路径直接查 Repository**：避免读路径走事件造成复杂度

---

## 4. 产品功能路线图 · 16 个模块

按交付价值与漏斗位置排序。每个模块都带：**目标 / 关键交付 / 工作量（人日） / 依赖**。

### 阶段一：吸引访客 → 高质量询盘（M1-M6）

#### M1. 智能询价表单 v2 · ★★★★★
- **目标**：单次询盘信息密度翻倍，同时降低弃填率
- **交付**：
  - 多步骤 Stepper（产品/数量 → 公司信息 → 备注/附件）
  - 实时校验：邮箱格式、企业邮检测（拒绝 gmail/qq 弱化）、公司域名 whois 查询（可选）
  - 附件上传（R2 直传 + 病毒扫描占位）
  - 表单分析埋点（第几步流失）
- **工作量**：5 人日
- **依赖**：v4.0 阶段 1 Repository 完成

#### M2. 产品对比 / 收藏 / Inquiry Cart · ★★★★
- **目标**：B2B 客户经常一次询 5-10 个 SKU，单产品询盘不够用
- **交付**：
  - 产品卡片"加入对比"按钮（最多 4 个）
  - 对比页：规格参数横向对比
  - "Inquiry Cart"侧边栏，多产品批量询价
  - 登录后跨设备同步（已有跨设备能力，复用）
- **工作量**：4 人日
- **依赖**：M1

#### M3. 多入口悬浮按钮 (WhatsApp / Live Chat / Email) · ★★★★
- **目标**：补足"即时联系"渠道，不让有意向的客户因表单流失
- **交付**：
  - 悬浮按钮组件（右下角，可配置渠道）
  - 工作时间智能切换（在线显示 LiveChat，离线显示 WhatsApp/Email）
  - 渠道在后台站点设置中配置
  - WhatsApp Click-to-Chat 链接（不接入官方 API，第一阶段够用）
  - 后续接 Tawk.to 或 Crisp 免费版作为 LiveChat
- **工作量**：3 人日
- **依赖**：v4.0 ConfigService（阶段 4）

#### M4. Exit-intent 弹窗 + 邮件订阅 · ★★★
- **目标**：捕获"差点离开"的访客，转化为线索
- **交付**：
  - 鼠标移向顶部触发弹窗（移动端用滚动深度替代）
  - 内容：行业报价手册 PDF 下载、产品目录 PDF、白皮书
  - 留邮箱后入库 `subscriber` 表，触发 welcome 邮件
  - 频次限制（每个浏览器 7 天最多一次）
- **工作量**：3 人日

#### M5. 询盘 SLA 看板 + 通知 · ★★★★★
- **目标**：销售响应时长直接决定转化率，必须有看板和告警
- **交付**：
  - 后台询盘列表新增 SLA 字段（已等待 X 小时）+ 红黄绿灯
  - 新询盘 1h 内未回复 → Slack/邮件提醒销售
  - 每日 09:00 cron 巡检所有未关闭询盘
  - 看板新增"今日新询盘 / 逾期数 / 平均响应时长"
- **工作量**：4 人日
- **依赖**：v4.0 EventBus（阶段 3）+ `core/scheduler/`

#### M6. Lead Scoring v1 · ★★★★★
- **目标**：销售时间是最稀缺资源，必须有客观打分把高质量线索顶上来
- **交付**：
  - 规则引擎：行为分（浏览深度/对比/收藏/Exit-intent） + 公司分（邮箱域 + 行业匹配 + 目标地区）
  - 0-100 分，事件驱动累加
  - 后台「高分线索」队列页面
  - 阈值在后台可配（避免硬编码）
- **工作量**：5 人日
- **依赖**：v4.0 EventBus + M5

### 阶段二：询盘 → 报价 → 跟进（M7-M9）

#### M7. 报价单系统（Quote Module） · ★★★★★【重头戏】
- **目标**：把"邮件来回报价"变成结构化、可追踪、客户能在门户看到的产品功能
- **交付**：
  - 后台从询盘创建报价（自动带入产品/客户）
  - 报价行项目：产品 / 数量 / 单价 / 折扣 / 备注
  - 全局字段：Incoterms / 付款条件 / 有效期 / 货币 / 备注
  - PDF 渲染（jspdf 或 Cloudflare Browser Rendering API）
  - 客户门户「我的报价」入口，可在线查看 / 确认 / 拒绝
  - 状态机：草稿 → 已发送 → 已查看 → 已确认/已拒绝 → 已下单（占位）
  - 历史版本（每次发送一个 revision）
- **工作量**：10 人日（重点模块）
- **依赖**：v4.0 阶段 1-3，M1（询盘升级）

#### M8. CRM-Lite · ★★★★
- **目标**：销售有"客户视角"，不再以"询盘记录"为主轴
- **交付**：
  - 客户公司档案：公司名 / 网址 / 行业 / 国家 / 规模 / 标签
  - 活动时间线：询盘 / 报价 / 邮件 / 浏览（埋点接入）
  - 跟进任务：截止日期、负责人、状态（待办/进行中/完成）
  - 销售分配（assignTo）+ 切换归属
  - 客户搜索 + 多标签筛选
- **工作量**：8 人日
- **依赖**：v4.0 阶段 6（features 迁移完成）+ M5/M6

#### M9. EDM 邮件营销 v1 · ★★★★
- **目标**：把销售从"每天写跟进邮件"中解放出来，自动化做 80% 的常规触达
- **交付**：
  - 邮件模板：HTML 可视化编辑（基于 Resend，简单先用 Markdown + 变量替换）
  - 自动化场景：
    1. 询盘 24h 未回复 → 自动发"我们正在准备报价"
    2. 报价 3 天未确认 → 自动发"是否还有疑问"
    3. 客户 30 天未联系 → 销售提醒（内部）
    4. 新产品发布 → 群发订阅用户
  - 退订管理：每封邮件带退订链接，退订入库
  - 触达统计：通过 Resend Webhook 记录 sent / delivered / opened / bounced
- **工作量**：7 人日
- **依赖**：M8 时间线、EventBus、`core/scheduler/` edm-tick.ts

### 阶段三：数据驱动 + 实验闭环（M10-M12）

#### M10. 业务数据看板 v2 · ★★★★
- **目标**：用一张图回答"我的获客生意现在怎么样"
- **交付**：
  - 询盘漏斗图（访问 → 提交 → 报价 → 确认）+ 每段转化率
  - 产品热度排行（被询次数 + 浏览次数）
  - 客户来源（UTM + Referer）
  - 周/月环比
  - 销售排行（询盘量、报价量、确认量）
- **工作量**：6 人日
- **依赖**：`core/observability/metrics.ts` + M5/M6/M7

#### M11. A/B 实验框架 · ★★★
- **目标**：所有页面改版都基于数据，不再"我觉得这个好看"
- **交付**：
  - 后台创建实验：名称 / 流量比例 / 变体 / 指标
  - 边缘分组（Worker 读 KV，cookie 持久化）
  - 前端 `<Experiment>` 组件包装
  - 实验报告：显著性检验、置信区间
- **工作量**：5 人日
- **依赖**：`core/ab-testing/` + `core/observability/`

#### M12. Lighthouse + 业务 SLA 监控 · ★★
- **目标**：性能不能漂移，错误率不能爆炸
- **交付**：
  - GitHub Actions 增加 Lighthouse CI（每次 PR 关键页面跑分）
  - 性能预算：LCP < 2.5s, CLS < 0.1, JS payload < 100KB
  - Cloudflare Workers Analytics Engine 接入 API 错误率告警
- **工作量**：3 人日

### 阶段四：AI 增值 + 国际化升级（M13-M16）

#### M13. AI 报价助手 · ★★★
- **目标**：销售在"创建报价"时获得 AI 建议价格 / 条款
- **交付**：
  - 给定客户分级 + 产品 + 数量 + 历史询盘 → 输出建议单价 + 备注
  - 接入 DeepSeek（复用 ai-routes）
  - 一键应用 / 修改
- **工作量**：4 人日
- **依赖**：M7 + M8

#### M14. AI 邮件助手 · ★★★
- **目标**：销售点"AI 起草"就有定制化跟进邮件
- **交付**：
  - 在询盘详情 / 客户详情 / 报价详情，按钮"AI 起草跟进邮件"
  - Prompt 拼接：客户活动时间线 + 当前上下文 + 公司风格（在站点设置中配置）
  - 输出 markdown，销售可改后发送（不直接发）
- **工作量**：3 人日
- **依赖**：M8

#### M15. AI 翻译质检 + 批量翻译 · ★★
- **目标**：当前 i18n 翻译靠人工，扩到 10+ 语言需要 AI 辅助
- **交付**：
  - 后台 TranslationManager 增加"AI 翻译"按钮（已有部分基础）
  - 置信度阈值（DeepSeek 输出 + 自检 prompt），低于阈值标记"需人工复核"
  - 批量翻译队列（Queue + Consumer）
- **工作量**：4 人日

#### M16. 货币 / 单位 / Incoterms 系统化 · ★★★
- **目标**：客户在荷兰看 EUR，在美国看 USD；报价单按客户偏好渲染
- **交付**：
  - `core/i18n-runtime/currency.ts`：基于 Cloudflare CF-IPCountry 自动建议
  - 客户登录后保存偏好（profile）
  - 产品价格、报价单全部走货币转换
  - 单位 / Incoterms 选择器集成到 M7 报价单
  - 汇率每日同步（cron 拉 exchangerate-api 或类似免费源）
- **工作量**：5 人日
- **依赖**：M7

---

## 5. 数据模型新增

> 全部为新增表，不动现有表结构。落入 `migrations/0009_*.sql` 起。

### 5.1 CRM 域
```sql
-- 客户公司档案（与 user 一对一，对应 customer 角色）
crm_customer_profile (
  user_id TEXT PRIMARY KEY,           -- FK -> user.id
  company_name TEXT,
  company_website TEXT,
  industry TEXT,
  country_code TEXT,
  company_size TEXT,                  -- 1-10 / 11-50 / 51-200 / 201-1000 / 1000+
  lifecycle_stage TEXT,               -- lead / mql / sql / opportunity / customer / churn
  source TEXT,                        -- inquiry / referral / ad / direct
  assigned_to TEXT,                   -- FK -> user.id (sales)
  notes TEXT,
  created_at INTEGER, updated_at INTEGER
);

-- 标签（多对多）
crm_tag (id, name, color);
crm_customer_tag (customer_id, tag_id);

-- 线索评分（每日快照）
crm_lead_score (
  customer_id TEXT, score INTEGER,
  behavior_score INTEGER, company_score INTEGER,
  computed_at INTEGER,
  PRIMARY KEY (customer_id, computed_at)
);

-- 活动时间线
crm_activity (
  id TEXT PRIMARY KEY,
  customer_id TEXT,
  type TEXT,                          -- inquiry / quote / email / view / login / download
  payload TEXT,                       -- JSON
  created_at INTEGER
);
CREATE INDEX idx_activity_customer ON crm_activity (customer_id, created_at DESC);

-- 跟进任务
crm_task (
  id TEXT PRIMARY KEY,
  customer_id TEXT,
  assigned_to TEXT,
  title TEXT, description TEXT,
  due_at INTEGER, status TEXT,        -- pending / in_progress / done / canceled
  created_at INTEGER, updated_at INTEGER
);
```

### 5.2 报价单域
```sql
quote (
  id TEXT PRIMARY KEY,
  inquiry_id TEXT,                    -- 来源询盘
  customer_id TEXT,
  number TEXT UNIQUE,                 -- Q-202605-0001
  status TEXT,                        -- draft / sent / viewed / confirmed / rejected / ordered
  currency TEXT, incoterms TEXT,
  payment_terms TEXT,
  subtotal INTEGER, tax INTEGER, total INTEGER,  -- 分为单位
  valid_until INTEGER,
  sent_at INTEGER, viewed_at INTEGER, confirmed_at INTEGER,
  pdf_r2_key TEXT,
  created_by TEXT, created_at INTEGER, updated_at INTEGER
);

quote_item (
  id TEXT PRIMARY KEY, quote_id TEXT,
  product_id TEXT, product_snapshot TEXT,  -- JSON 冷冻
  qty INTEGER, unit_price INTEGER, discount INTEGER, subtotal INTEGER,
  notes TEXT, sort_order INTEGER
);

quote_revision (
  id TEXT PRIMARY KEY, quote_id TEXT,
  revision_number INTEGER, snapshot TEXT,  -- 完整 JSON
  created_by TEXT, created_at INTEGER
);
```

### 5.3 EDM 域
```sql
email_template (id, name, subject, body_md, variables_schema_json, ...);
email_campaign (id, template_id, name, audience_filter_json, status, scheduled_at, ...);
email_send_log (
  id, campaign_id, customer_id, to_email,
  status,                             -- queued / sent / delivered / opened / clicked / bounced / complained / unsubscribed
  resend_id, sent_at, opened_at, ...
);
email_subscription (
  customer_id, list_name, subscribed_at, unsubscribed_at, source
);
```

### 5.4 实验 & 特性开关 & 埋点
```sql
feature_flag (key, type, value_json, enabled, updated_at, updated_by);
ab_experiment (id, name, status, variants_json, allocation_json, metric, start_at, end_at);
ab_assignment (experiment_id, subject_id, variant, assigned_at);

-- 业务事件埋点（hot：D1；cold：定期归档到 R2）
metric_event (
  id, type, payload_json, subject_id, session_id, created_at
);
CREATE INDEX idx_metric_type_time ON metric_event (type, created_at DESC);
```

### 5.5 杂项
```sql
subscriber (email, source, locale, ip_country, created_at);  -- Exit-intent 留资
livechat_message (id, session_id, from, content, channel, created_at);  -- 可选
```

---

## 6. 6 个月时间轴

> 周为单位。架构 v4.0 与 v5.0 产品模块并行；前 4 周以架构为主，第 5 周起业务模块大量启动。

| 周 | 架构（v4.0）              | 产品（v5.0）            | 备注 |
|---|---|---|---|
| W01 | 阶段 0 基础设施铺垫       | —                       | path alias、core/ 骨架、Vitest |
| W02 | 阶段 1 Repository（前半） | —                       | inquiry/cms/comment 先迁 |
| W03 | 阶段 1 Repository（后半） | M1 智能询价表单 v2 启动 | 重叠 |
| W04 | 阶段 2 Service           | M1 收尾                 |  |
| W05 | 阶段 3 EventBus          | M5 SLA 看板 + M3 多入口  |  |
| W06 | 阶段 4 ConfigService     | M2 Inquiry Cart + M4 Exit-intent |  |
| W07 | 阶段 5 Policy 矩阵       | M6 Lead Scoring v1      |  |
| W08 | —                        | M6 收尾 + M7 报价单（启动） |  |
| W09 | 阶段 6 features 迁移（批1）| M7 报价单（核心）        |  |
| W10 | 阶段 6 features 迁移（批2）| M7 报价单（PDF + 客户门户）|  |
| W11 | —                        | M7 收尾 + M8 CRM-Lite（启动）|  |
| W12 | 阶段 7 CMS Engine        | M8 CRM-Lite（核心）      |  |
| W13 | 阶段 7 CMS Engine        | M8 收尾 + M9 EDM（启动） |  |
| W14 | —                        | M9 EDM 自动化场景        |  |
| W15 | —                        | M9 收尾 + M10 Dashboard v2 |  |
| W16 | 阶段 8 测试加固          | M10 收尾                 |  |
| W17 | 阶段 8 测试加固          | M11 A/B 实验框架         |  |
| W18 | —                        | M11 收尾 + M12 监控      |  |
| W19 | —                        | M13 AI 报价助手          |  |
| W20 | —                        | M14 AI 邮件助手          |  |
| W21 | —                        | M15 AI 翻译质检          |  |
| W22 | —                        | M16 货币/单位/Incoterms（核心）|  |
| W23 | 阶段 9 文档 + ADR        | M16 收尾                 |  |
| W24 | 总体回归 + 上线          | 总体回归 + 上线          |  |

---

## 7. 度量体系（KPI / OKR）

### 7.1 北极星
**每月高质量询盘数**：Lead Score ≥ 60 的询盘数量

### 7.2 漏斗指标
| 漏斗节点 | 指标 | 现状 | 目标（6 个月后） |
|---|---|---|---|
| 访问 → 提交 | 询盘转化率 | 待测 | +30% 相对值 |
| 提交 → 响应 | 平均首次响应时长 | 待测 | < 1 小时（工作时间） |
| 提交 → 报价 | 报价发出率 | 待测 | ≥ 70% |
| 报价 → 确认 | 报价确认率 | 待测 | ≥ 20% |
| 老客户 | 90 天复访率 | 0（无数据） | 建立基线 |

### 7.3 业务质量
- 自然搜索流量（GSC）：环比 +X%
- AI 文章生成产量 / 月：现状 X，目标 Y
- 翻译覆盖率：英中 100%，扩展至 5 语言

### 7.4 体验质量
- 核心页 Lighthouse 性能 ≥ 95
- LCP P95 < 2.5s
- API P95 < 300ms
- Workers 错误率 < 0.1%

---

## 8. 测试与质量保障

### 8.1 测试金字塔
| 层级 | 工具 | 覆盖目标 | 跑在哪 |
|---|---|---|---|
| 单元测试 | Vitest + better-sqlite3 | Repository / Service ≥ 60% 行 | 本地 + CI |
| 集成测试 | Vitest + miniflare | 关键 Hono 路由 + D1 真实查询 | CI |
| E2E | Playwright | 询盘 / 登录 / 报价 / 评论 6 条核心路径 | CI |
| 视觉回归 | Playwright snapshot（可选）| 后台关键页面 | 本地 |
| Lighthouse CI | @lhci/cli | 首页 / 产品 / 列表 | CI |
| Mutation testing | Stryker（可选） | service/ 关键文件 | 本地按需 |

### 8.2 CI 流水线（v5.0 目标态）
```
push → install → lint → type-check → unit → integration → build →
e2e (preview deployment) → lighthouse → deploy (main only)
```

### 8.3 测试数据策略
- 种子数据：每个 feature 一个 `seed/dev-<feature>.sql`
- 单测：工厂函数 `makeUser()` / `makeQuote()` 避免散落
- E2E：每次跑前 reset D1 local + 跑种子

---

## 9. 运维与可观测性

### 9.1 日志
- **结构化 JSON Line**：`{ ts, level, trace_id, user_id, event, payload }`
- 通过 `console.log` 输出（Workers 友好），由 Cloudflare Logpush 推送到 R2
- 关键事件双写到 D1 `metric_event`（便于近实时查询）

### 9.2 指标
- 业务事件用 `core/observability/metrics.ts`：写 KV 计数器 + 每 30 分钟 cron 聚合到 D1
- 错误率 / 延迟用 Cloudflare Analytics Engine（免费层够用）
- Dashboard 直接读 D1 聚合表

### 9.3 告警
| 触发 | 渠道 | 阈值 |
|---|---|---|
| API 错误率 > 1% / 5min | Slack | 立即 |
| 询盘 1h 未响应 | Slack + Email | 工作时间内 |
| 关键 cron 失败 | Slack | 立即 |
| Resend 邮件 bounce 率 > 5% | Slack | 每日聚合 |
| D1 / R2 / KV 接近免费额度 | Slack | 80% 警告 |

### 9.4 运行手册（Runbook）
- `docs/runbook/incident-template.md`
- `docs/runbook/rotate-secrets.md`
- `docs/runbook/restore-d1.md`
- `docs/runbook/redeploy.md`

---

## 10. 商业化与成本

### 10.1 Cloudflare 免费层 vs v5.0 用量预估
| 资源 | 免费额度 | v5.0 预估 | 余量 |
|---|---|---|---|
| Workers 请求 | 10 万/天 | 2-5 万 | 充足 |
| D1 读 | 500 万/天 | 50 万 | 充足 |
| D1 写 | 10 万/天 | 5 千 | 充足 |
| D1 存储 | 5 GB | < 1 GB | 充足 |
| R2 存储 | 10 GB | 2-5 GB（PDF + 附件） | 充足 |
| R2 操作 A 类 | 100 万/月 | 1 万 | 充足 |
| KV 读 | 10 万/天 | 5 万 | 接近 |
| KV 写 | 1000/天 | 200 | 充足 |
| Queues 操作 | 10 万/月 | 5 千 | 充足 |
| Resend 邮件 | 100/天 | 50-80 | 接近，**EDM 上线后可能超** |

### 10.2 可能突破免费层的点
- **Resend 邮件**：EDM 自动化上线后可能 > 100/天 → 升级 $20/月（5 万/月）
- **DeepSeek 调用**：AI 报价/邮件助手放大调用量 → 按 token 计，月预算建议 $20
- **WhatsApp Cloud API**（M3 升级）：免费 1000 对话/月，超出按地区计费

### 10.3 收益侧（如何衡量 ROI）
- 假设月询盘 200 → 报价 100 → 确认 20 → 客单 $5000 → 月营收 $100k
- v5.0 目标：提升每段转化率，**6 个月后报价确认率从未知 → 25%**
- 增加月度高质量询盘 30%，相当于额外 $30k/月（粗估）

---

## 11. 风险与缓解

| 风险 | 等级 | 缓解 |
|---|---|---|
| v4.0 重构与 v5.0 并行冲突 | 高 | 严格按"前 4 周以架构为主"节奏；每个 v5.0 模块开工前确认 v4.0 该领域已迁移 |
| 报价单 PDF 渲染在 Workers 受限 | 中 | 优先用 jspdf（纯 JS）；备选 Cloudflare Browser Rendering API（付费但稳） |
| EDM 自动化误发 | 高 | 上线前 Dry-run 模式（不真发，只入库）；退订链接必须；每个 campaign 必经销售确认 |
| Lead Scoring 阈值偏差 | 中 | 头 2 周仅展示分数不触发动作；销售人工审核后再启用自动分配 |
| D1 写入压力（埋点） | 中 | 用 KV 计数器 + 定时聚合；细粒度埋点写 R2 而非 D1 |
| AI 调用成本失控 | 中 | ApiConfigManager 接日预算上限；超额自动降级 / 关闭 |
| 邮件触达率（SPF/DKIM/DMARC） | 中 | 上线 EDM 前必须 DMARC=quarantine；监控 Resend bounce 率 |
| 单元测试引入 better-sqlite3 与 D1 行为差异 | 低 | 关键 Repository 加 miniflare 集成测试兜底 |

---

## 12. 验收标准

### 12.1 架构（沿用 v4.0 验收标准 §7）
- [ ] `src/lib/` 不再存在；所有代码归属 `core/` 或 `features/`
- [ ] 任意 Hono 路由文件 < 200 行
- [ ] 单元测试 ≥ 60% 行覆盖
- [ ] 新增 CMS 集合 ≤ 30 行声明代码
- [ ] 新增通知渠道 ≤ 1 个文件

### 12.2 产品
- [ ] 询盘提交支持多步骤 + 附件 + 公司域名校验
- [ ] 后台询盘列表带 SLA 红黄绿灯
- [ ] Lead Scoring 自动计算并展示在后台
- [ ] 报价单：创建 / 发送 / PDF / 客户门户查看 / 确认 链路全通
- [ ] CRM-Lite：客户档案 / 时间线 / 任务三件套可用
- [ ] EDM：4 个自动化场景跑通 + 退订管理生效
- [ ] Dashboard v2 显示完整漏斗 + 销售排行

### 12.3 工程
- [ ] CI 包含 unit + integration + e2e + Lighthouse 全套
- [ ] 所有定时任务集中在 `core/scheduler/registry.ts`
- [ ] 所有业务事件经过 EventBus，订阅集中在 `core/bootstrap.ts`
- [ ] `docs/architecture.md` + `docs/adding-a-feature.md` + 5+ ADR 完整

### 12.4 业务
- [ ] 北极星指标（月度高质量询盘数）建立基线 + 月环比可观测
- [ ] 漏斗每一段转化率可在 Dashboard 实时查看
- [ ] 报价确认率有数据，作为后续优化输入

---

## 13. 推进建议

1. **本周先做**：与团队/相关方对齐本 plan 后，先开 v4.0 阶段 0（基础设施铺垫，1-2 天即可），让架构改造的"起跑线"先立起来
2. **每月一次回顾**：跑通的模块过 KPI；未跑通的模块决定砍/延/换
3. **每个新模块 PR**：必须带 ADR 摘要 + 测试 + 文档更新；保持"重构期质量不降"
4. **保留弹性**：M11/M12/M15 属于"增益型"，若主线模块工期吃紧可整体后置到 v5.1
5. **早期重点关注 M5/M6/M7**：这三个模块是询盘漏斗的关键改造点，预期 ROI 最高
