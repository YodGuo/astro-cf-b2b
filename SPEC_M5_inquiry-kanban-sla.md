# SPEC · M5 询盘看板 + SLA + 自动分派

- **来源**：[PLAN_v5.0.md §4 M5](./PLAN_v5.0.md)
- **优先级**：★★★★★（第一梯队）
- **预估工作量**：MVP 4 人日 / Full 8 人日
- **依赖**：可在当前 `src/lib/` 平铺结构上直接落地；v4.0 重构后只需 import 改路径
- **基线代码**：`src/lib/inquiry-routes.ts` / `src/lib/inquiry-schemas.ts` / `src/components/admin/InquiryList.tsx` / `migrations/consolidated.sql` 第 130-144 行

---

## 0. 目标 & 不目标

### 0.1 目标
1. **看板视图**：`/admin/inquiries` 新增 Kanban 视图（new → processing → quoted → closed 四列），与表格视图切换
2. **SLA 计算**：每条询盘有"剩余响应时间"，UI 显示红/黄/绿三档；逾期自动告警
3. **自动分派**：新询盘根据规则（产品标签 / 国家 / AI 分类 / 轮询）自动分配 `assigned_to`
4. **首次响应追踪**：销售首次发消息/笔记/状态变更时，`responded_at` 自动落库
5. **每日巡检**：cron 扫描所有未关闭询盘，触发逾期 Slack/邮件提醒

### 0.2 不做（明确边界）
- ❌ 报价单系统（M7 独立模块，不在本 spec 内）
- ❌ Lead Scoring（M6 独立模块）
- ❌ 客户合并/去重（CRM-Lite 范畴，M8）
- ❌ 工作时间 / 时区精算（v1 假设单时区配置；v2 再细化）
- ❌ 多人协作冲突解决（同时编辑用最后写入胜，不做乐观锁）

---

## 1. 业务规则定义

### 1.1 SLA 阈值（可配置）
| 当前状态 | 期望下一步动作 | SLA 阈值（小时） | UI 颜色梯度 |
|---|---|---|---|
| new | 销售首次响应（任意：状态变更 / 消息 / 笔记） | **1h** | 绿 ≤ 30min · 黄 30-60min · 红 > 60min |
| processing | 发出报价（status → quoted 或上传 inquiry_quote） | **24h** | 绿 ≤ 12h · 黄 12-24h · 红 > 24h |
| quoted | 客户确认或销售跟进 | **72h** | 绿 ≤ 36h · 黄 36-72h · 红 > 72h |
| closed | — | — | — |
| spam | — | — | — |

> 阈值存 `site_settings` key=`inquiry.sla_config`，后台 UI 可改；每个站点可独立配置。

### 1.2 状态机扩展
现有状态保留不变（`new` / `processing` / `quoted` / `closed` / `spam`）。新增字段衍生标签**不**入状态枚举，只在 UI 计算：
```
sla_status = "green" | "yellow" | "red"
```

### 1.3 自动分派规则（按优先级匹配，首条命中即用）
```yaml
rules:
  - name: "AI 高优先级 → 主管"
    when: { ai_priority: "high" }
    assignTo: { userId: "<config:supervisor_user_id>" }
  - name: "中国客户 → 张三"
    when: { country: "CN" }
    assignTo: { userId: "<config:sales_cn_user_id>" }
  - name: "OEM 询盘 → OEM 组"
    when: { oem_required: true }
    assignTo: { teamRoundRobin: "oem-team" }
  - name: "默认 → 轮询全销售"
    when: {}
    assignTo: { teamRoundRobin: "default-sales" }
```

规则结构：
- `when`：字段 = 值，多个字段是 AND；缺省匹配全部
- `assignTo.userId`：固定指派到某用户
- `assignTo.teamRoundRobin`：在指定团队内按上次分派时间轮询（KV 存上次指针）

存储：`site_settings` key=`inquiry.routing_rules`，JSON 数组。

### 1.4 首次响应判定
`responded_at` 在以下任一动作首次发生时，写入当前时间（已有值则不覆盖）：
- 管理员 PATCH 状态从 `new` → 任意其它（不含 `spam`）
- 管理员 POST `/messages`（admin 发消息）
- 管理员 POST `/notes` visibility=`customer`（管理员留客户可见笔记）

---

## 2. 数据模型变更

### 2.1 新增迁移文件 `migrations/0009_inquiry_sla.sql`

```sql
-- M5: Inquiry SLA + assignment
-- Adds tracking columns for SLA calculation and ownership.
-- All columns nullable to keep existing rows valid.

ALTER TABLE inquiries ADD COLUMN assigned_to TEXT DEFAULT NULL;
ALTER TABLE inquiries ADD COLUMN assigned_at DATETIME DEFAULT NULL;
ALTER TABLE inquiries ADD COLUMN responded_at DATETIME DEFAULT NULL;
ALTER TABLE inquiries ADD COLUMN last_activity_at DATETIME DEFAULT NULL;

-- Cached SLA breach level. NULL = not computed yet. Updated by cron + on
-- status transitions. Cached because UI sorts/filters by this and we don't
-- want to recompute on every list query.
ALTER TABLE inquiries ADD COLUMN sla_status TEXT DEFAULT NULL;
-- Wall-clock deadline based on the row's current stage + sla_config.
-- Recomputed when status changes; the cron just reads this.
ALTER TABLE inquiries ADD COLUMN sla_due_at DATETIME DEFAULT NULL;

-- Backfill last_activity_at for legacy rows to avoid sla_status flipping
-- everything to "red" on first cron run.
UPDATE inquiries SET last_activity_at = created_at WHERE last_activity_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_inquiries_assigned ON inquiries(assigned_to, status);
CREATE INDEX IF NOT EXISTS idx_inquiries_sla ON inquiries(sla_status, sla_due_at);
CREATE INDEX IF NOT EXISTS idx_inquiries_active ON inquiries(status, last_activity_at);

-- Audit trail for assignment changes (separate from admin_audit_log to allow
-- quick lookup per inquiry without scanning the full audit).
CREATE TABLE IF NOT EXISTS inquiry_assignments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  inquiry_id INTEGER NOT NULL REFERENCES inquiries(id) ON DELETE CASCADE,
  assigned_to TEXT NOT NULL,
  assigned_by TEXT,                      -- NULL if auto-assigned
  reason TEXT,                            -- rule name or 'manual'
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_inquiry_assignments_inquiry ON inquiry_assignments(inquiry_id, created_at);
```

### 2.2 关于 `id` 类型的已知不一致
`inquiries.id` 当前是 `INTEGER PRIMARY KEY AUTOINCREMENT`，但 `inquiry-routes.ts:144` 用 `crypto.randomUUID()` 作为绑定参数。SQLite 会在绑定 INTEGER 列时拒绝非数字字符串。

**先决条件**（不在本 spec 实现，但 spec 落地前需修正）：选其一
1. 修代码：删除 `crypto.randomUUID()`，让 D1 用自增 `lastInsertRowid`（返回到响应里）
2. 改 schema：`inquiries.id TEXT PRIMARY KEY` + 全表外键改 TEXT

**本 spec 假设方案 1**（改动小、向后兼容、不动外键表）。验证一下当前是否已经在跑（也许 D1 静默接受了 UUID → ROWID 默认值）。

### 2.3 默认配置种子
新增 `scripts/seed/dev-sla.sql`：
```sql
INSERT OR REPLACE INTO site_settings (key, value) VALUES
  ('inquiry.sla_config', '{
    "new": { "hours": 1, "yellow_pct": 50 },
    "processing": { "hours": 24, "yellow_pct": 50 },
    "quoted": { "hours": 72, "yellow_pct": 50 }
  }'),
  ('inquiry.routing_rules', '[
    { "name": "default", "when": {}, "assignTo": { "teamRoundRobin": "default-sales" } }
  ]'),
  ('inquiry.teams', '{
    "default-sales": [],
    "oem-team": []
  }'),
  ('inquiry.notify.slack_webhook', ''),
  ('inquiry.notify.breach_email', '');
```

---

## 3. API 设计

> 路径前缀：`/api/admin/inquiries`（沿用现有 `adminInquiry` 子路由）。鉴权继承父路由（admin role check）。新增端点全部用 `c.get('admin')` 取当前用户。

### 3.1 增强现有端点

#### GET `/api/admin/inquiries`
**新增 query 参数**：
- `assignedTo`: user.id | `me` | `unassigned`
- `slaStatus`: `green` | `yellow` | `red`
- `view`: `list` | `kanban`（控制返回字段：kanban 模式带计算后的 SLA 字段）

**响应新增字段**（每条 entry）：
```ts
{
  id, customerEmail, customerName, status, createdAt, itemCount, productNames,
  // 新增
  assignedTo: string | null,            // user.id
  assignedToName: string | null,         // joined user.name
  respondedAt: string | null,
  lastActivityAt: string | null,
  slaStatus: 'green' | 'yellow' | 'red' | null,
  slaDueAt: string | null,
  slaRemainingMinutes: number | null,    // 计算字段：(sla_due_at - now) / 60s；负数=已逾期
}
```

**SQL 改造**（节选 SELECT + WHERE）：
```sql
SELECT i.id, i.customer_email, i.customer_name, i.status, i.created_at,
       i.assigned_to, u.name AS assigned_to_name,
       i.responded_at, i.last_activity_at,
       i.sla_status, i.sla_due_at,
       CAST((julianday(i.sla_due_at) - julianday('now')) * 24 * 60 AS INTEGER) AS sla_remaining_minutes,
       COUNT(it.id) AS item_count,
       GROUP_CONCAT(it.product_name, ', ') AS product_names
  FROM inquiries i
  LEFT JOIN inquiry_items it ON it.inquiry_id = i.id
  LEFT JOIN user u ON u.id = i.assigned_to
  WHERE 1=1
    AND (? IS NULL OR i.status = ?)
    AND (? IS NULL OR i.assigned_to = ?)
    AND (? IS NULL OR i.sla_status = ?)
  GROUP BY i.id
  ORDER BY ...
```

#### PATCH `/api/admin/inquiries/:id/status`
**行为变更**：状态从 `new` 转出时，若 `responded_at` 为空则一并设置：
```sql
UPDATE inquiries
   SET status = ?,
       responded_at = COALESCE(responded_at, CURRENT_TIMESTAMP),
       last_activity_at = CURRENT_TIMESTAMP,
       sla_due_at = ?,           -- 重新计算下一阶段截止
       sla_status = ?
 WHERE id = ?
```

#### POST `/api/admin/inquiries/:id/messages` & POST `/api/admin/inquiries/:id/notes`
**行为变更**：写入后异步触发：
```ts
await markFirstResponseIfNeeded(c.env.DB, inquiryId);
await touchActivity(c.env.DB, inquiryId);
await recomputeSla(c.env.DB, inquiryId);
```

### 3.2 新增端点

#### `GET /api/admin/inquiries/kanban`
**用途**：Kanban 视图的优化端点，一次性按列分组返回。
**Query**：`assignedTo`（同列表）
**响应**：
```ts
{
  columns: {
    new:        { entries: Entry[], total: number },
    processing: { entries: Entry[], total: number },
    quoted:     { entries: Entry[], total: number },
    closed:     { entries: Entry[], total: number },  // 仅最近 30 天 + limit 20
  },
  meta: {
    counts: { new: 12, processing: 5, quoted: 8, closed: 47 },
    breachCount: 3,            // sla_status='red' 总数
  }
}
```

**SQL**：单次查询 + 应用层按 status 分桶；closed 单独子查询带过滤。

#### `PATCH /api/admin/inquiries/:id/assign`
**Body**:
```ts
{ assignedTo: string | null, reason?: string }   // null = 取消分派
```
**逻辑**：
1. 写 `inquiries.assigned_to` + `assigned_at`
2. 写 `inquiry_assignments` 审计行（`assigned_by` = 当前 admin）
3. 写 `admin_audit_log`（沿用 `writeAuditAsync`）
4. 异步触发：通知被分派人（Slack/Email）

**响应**：`{ ok: true, assignedTo, assignedToName }`

#### `POST /api/admin/inquiries/:id/auto-assign`
**用途**：手动触发自动分派规则（例如规则修改后批量重跑）
**逻辑**：调用 `pickAssignee(inquiry, rules)`，写入 assigned_to + 审计行
**响应**：`{ ok: true, assignedTo, ruleName }`

#### `GET /api/admin/inquiries/sla/config`
**响应**：当前 `inquiry.sla_config` + `inquiry.routing_rules` + `inquiry.teams` JSON

#### `PUT /api/admin/inquiries/sla/config`
**Body**：完整 sla_config + routing_rules + teams
**逻辑**：Zod 严格校验 → 写 `site_settings` → 审计 → **不立即重算所有行**，由下次 cron 处理

#### `POST /api/admin/inquiries/sla/recompute`
**用途**：手动触发全表 SLA 重算（调试 / 阈值修改后立即生效）
**逻辑**：扫描 status IN (new, processing, quoted) 的行，重算 `sla_due_at` + `sla_status` + 触发逾期事件
**返回**：`{ ok: true, scanned: N, breached: M }`

### 3.3 Zod schemas（新增到 `inquiry-schemas.ts`）
```ts
export const slaConfigSchema = z.object({
  new:        z.object({ hours: z.number().positive(), yellow_pct: z.number().min(0).max(100) }),
  processing: z.object({ hours: z.number().positive(), yellow_pct: z.number().min(0).max(100) }),
  quoted:     z.object({ hours: z.number().positive(), yellow_pct: z.number().min(0).max(100) }),
});

export const routingRuleSchema = z.object({
  name: z.string().min(1).max(80),
  when: z.record(z.string(), z.union([z.string(), z.boolean(), z.number()])).default({}),
  assignTo: z.union([
    z.object({ userId: z.string().min(1) }),
    z.object({ teamRoundRobin: z.string().min(1) }),
  ]),
});

export const assignBodySchema = z.object({
  assignedTo: z.string().nullable(),
  reason: z.string().max(200).optional(),
});
```

---

## 4. UI 设计

### 4.1 视图切换 + 顶部工具栏
```
┌─────────────────────────────────────────────────────────────────────────────┐
│  询盘管理                                                                    │
│  ─────────────────────────────────────────────────────────────────────────  │
│  ┌─────────┬─────────┐                            ┌──────────┬──────────┐  │
│  │ ▣ 看板  │ ☰ 列表  │  [全部状态▾] [所有人▾] 🔴3 │ 导出CSV  │ 自动分派 │  │
│  └─────────┴─────────┘                            └──────────┴──────────┘  │
│  [🔍 搜索邮箱/姓名/公司...                                              ]  │
└─────────────────────────────────────────────────────────────────────────────┘
```

- 视图切换状态保存在 URL `?view=kanban` 和 localStorage
- "所有人▾" 下拉：我的 / 全部 / 未分派 / 具体某人
- 红色 🔴3 是当前过滤条件下逾期数量徽标，点击 = 一键过滤 slaStatus=red

### 4.2 Kanban 视图
```
┌─ 新询盘 (12) ──┐ ┌─ 处理中 (5) ───┐ ┌─ 已报价 (8) ───┐ ┌─ 已关闭 (47) ──┐
│  🔴 #1234       │ │  🟡 #1230      │ │  🟢 #1225      │ │  ▢ #1199       │
│  acme@x.com     │ │  buyer@y.com   │ │  ceo@z.com     │ │  old@a.com     │
│  3 件 · CN      │ │  1 件 · DE     │ │  5 件 · US     │ │  closed 2d ago │
│  ⏱ 逾期 23min   │ │  ⏱ 14h 剩      │ │  ⏱ 36h 剩     │ │                │
│  👤 张三        │ │  👤 李四       │ │  👤 张三       │ │  👤 张三       │
│  ┌──────────┐   │ │                │ │                │ │                │
│  │ 接手 → 处理│   │ │                │ │                │ │                │
│  └──────────┘   │ │                │ │                │ │                │
├─────────────────┤ ├────────────────┤ ├────────────────┤ ├────────────────┤
│  🟢 #1233       │ │  🟢 #1229      │ │  🟢 #1224      │ │  ▢ #1198       │
│  ...            │ │  ...           │ │  ...           │ │  ...           │
└─────────────────┘ └────────────────┘ └────────────────┘ └────────────────┘
                                                          [显示更多 30 条 ▾]
```

**卡片元素**：
- 左上：SLA 灯（🔴🟡🟢⬜）+ ID
- 行 1：客户邮箱（截断）
- 行 2：N 件 · 国家代码
- 行 3：⏱ 剩余/逾期时长（实时计算，每分钟前端 tick）
- 行 4：👤 分派给（点击切换分派 popover）
- 悬浮：显示"接手 → 处理"快捷按钮（仅未分派或非我的卡片）
- 点击卡片：进详情页

**列交互**：
- **拖拽改状态**：拖到下一列触发 PATCH `/status`（v1 只允许向前推进，禁止向后；spam 列除外）
- **Closed 列**：默认只显示最近 30 天 limit 20，底部"显示更多"懒加载
- **空列**：显示鼓励文案 + 引导按钮

**性能**：单次 `/kanban` 查询返回全部数据；前端不再二次过滤；翻页只对 closed 列触发。

### 4.3 列表视图（增强当前 InquiryList）
新增列：
| 编号 | 客户 | 询价产品 | 状态 | **SLA** | **负责人** | 创建时间 | 操作 |
|---|---|---|---|---|---|---|---|
| #1234 | acme@x.com 张三 | 产品A, 产品B | 🔵 新 | 🔴 逾期 23min | 👤 张三 ▾ | 2025-05-15 14:23 | 查看 |

- SLA 列可点击切换排序：剩余时间升序（最紧急在前）
- 负责人列下拉直接改派（不进详情页）
- 行右键：批量选择 + 批量分派 / 批量改状态

### 4.4 详情页增强（`/admin/inquiries/[id]`）
顶部状态栏增加：
```
┌──────────────────────────────────────────────────────────────┐
│ #1234 · acme@x.com · 张三                                     │
│ 状态: 🔵 新询盘 → [接手 → 处理]    SLA: 🔴 已逾期 23 分钟     │
│ 负责人: [👤 未分派 ▾]  分派历史: 2 次  首次响应: —          │
└──────────────────────────────────────────────────────────────┘
```

**侧边栏新增"时间线"模块**（按时间倒序）：
- 询盘提交 · 2 小时前
- 自动分派 → 张三（规则：默认轮询）· 2 小时前
- 改派 → 李四（管理员手动）· 1 小时前
- 状态变更 new → processing · 30 分钟前
- 笔记 (内部) · 25 分钟前
- 消息 (admin → customer) · 20 分钟前

### 4.5 SLA 配置页（`/admin/inquiries/sla-config`，新建）
- 三阶段阈值表单（数字 + yellow 比例）
- 路由规则可视化编辑（拖拽排序、增删条件、选择 assignTo 类型）
- 团队管理（增删团队、添加成员）
- "测试规则"：输入虚构询盘 → 显示命中哪条规则 + 分派给谁
- 保存后弹"是否立即重算 SLA？"按钮

### 4.6 组件文件落点
```
src/components/admin/
├── InquiryList.tsx              # 增强：新列 + 视图切换路由
├── InquiryKanban.tsx            # 【新】
├── InquiryKanbanCard.tsx        # 【新】
├── InquirySlaBadge.tsx          # 【新】共享：SLA 灯+剩余
├── InquiryAssigneePicker.tsx    # 【新】共享：分派下拉
├── InquiryTimeline.tsx          # 【新】详情页时间线
├── InquirySlaConfig.tsx         # 【新】配置页
└── shared/
    └── useInquirySla.ts         # 【新】hook：每分钟 tick 算 remaining
```

---

## 5. 业务逻辑模块

> 全部放在 `src/lib/inquiry-sla.ts`（新建）。v4.0 重构后迁到 `features/inquiry/sla/`。

### 5.1 `computeSlaDueAt(status, lastTransitionAt, config)`
```ts
export function computeSlaDueAt(
  status: InquiryStatus,
  baseAt: Date,
  config: SlaConfig,
): Date | null {
  const stage = config[status as 'new' | 'processing' | 'quoted'];
  if (!stage) return null;
  return new Date(baseAt.getTime() + stage.hours * 3600_000);
}
```

### 5.2 `computeSlaStatus(slaDueAt, config, stage)`
```ts
export function computeSlaStatus(
  slaDueAt: Date | null,
  now: Date,
  stage: { hours: number; yellow_pct: number },
): 'green' | 'yellow' | 'red' {
  if (!slaDueAt) return 'green';
  const totalMs = stage.hours * 3600_000;
  const remaining = slaDueAt.getTime() - now.getTime();
  if (remaining < 0) return 'red';
  if (remaining < totalMs * (stage.yellow_pct / 100)) return 'yellow';
  return 'green';
}
```

### 5.3 `recomputeSla(db, inquiryId)`
读 inquiry → 读 config → 根据当前 status 算 due_at + status → 写回。在以下时机调用：
- 状态变更后
- 配置变更（手动触发 `/sla/recompute`）
- cron 巡检（批量）

### 5.4 `pickAssignee(inquiry, rules, db, env)`
```ts
async function pickAssignee(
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
      const teamName = rule.assignTo.teamRoundRobin;
      const members = ctx.teams[teamName] ?? [];
      if (members.length === 0) continue;          // 团队空，跳到下一条规则
      const ptrKey = `inq-rr-ptr:${teamName}`;
      const prev = await ctx.kv.get(ptrKey);
      const prevIdx = prev ? parseInt(prev, 10) : -1;
      const nextIdx = (prevIdx + 1) % members.length;
      await ctx.kv.put(ptrKey, String(nextIdx));
      return { userId: members[nextIdx], ruleName: rule.name };
    }
  }
  return null;
}

function matchesWhen(inquiry: InquiryRow, when: Record<string, unknown>): boolean {
  for (const [k, v] of Object.entries(when)) {
    if ((inquiry as any)[snake(k)] !== v) return false;
  }
  return true;
}
```

### 5.5 `markFirstResponseIfNeeded(db, inquiryId)`
```ts
await db.prepare(
  `UPDATE inquiries
      SET responded_at = COALESCE(responded_at, CURRENT_TIMESTAMP)
    WHERE id = ? AND responded_at IS NULL`,
).bind(inquiryId).run();
```

### 5.6 自动分派挂接到询盘创建
在 `publicInquiry.post('/')` 现有 `await Promise.allSettled([...])` 之后：
```ts
// Auto-assign (best effort; failure doesn't break inquiry creation).
c.executionCtx.waitUntil(autoAssignNew(c.env, inquiryId).catch(console.error));
```

`autoAssignNew()` 读配置 → 调 `pickAssignee` → 写入 → 发通知。

---

## 6. 定时任务（cron）

### 6.1 路径与注册
当前 `wrangler.toml` 中若已有 `[triggers] crons`，复用；否则新增。建议**两个 cron**：

```toml
[triggers]
crons = [
  "*/5 * * * *",   # 每 5 分钟扫一次：低延迟 SLA 状态翻转
  "7 9 * * *",     # 每天 09:07 本地：日报告警，避开整点突刺
]
```

入口：`src/pages/api/_cron.ts`（如不存在则新建），按 `request.cf?.scheduledTime` 区分；v4.0 重构后迁到 `core/scheduler/registry.ts`。

### 6.2 5 分钟 cron · `recomputeSlaBatch`
```ts
async function recomputeSlaBatch(env: Env) {
  const rows = await env.DB
    .prepare(`SELECT id, status, last_activity_at, sla_status
                FROM inquiries
               WHERE status IN ('new','processing','quoted')`)
    .all<{ id: number; status: string; last_activity_at: string; sla_status: string | null }>();

  const config = await readSlaConfig(env);
  const now = new Date();
  const newlyBreached: number[] = [];

  for (const r of rows.results ?? []) {
    const due = computeSlaDueAt(r.status as any, new Date(r.last_activity_at), config);
    const stage = config[r.status as keyof typeof config];
    const status = stage ? computeSlaStatus(due, now, stage) : null;
    if (status !== r.sla_status) {
      await env.DB.prepare(
        `UPDATE inquiries SET sla_status = ?, sla_due_at = ? WHERE id = ?`,
      ).bind(status, due?.toISOString(), r.id).run();
    }
    if (status === 'red' && r.sla_status !== 'red') {
      newlyBreached.push(r.id);
    }
  }

  for (const id of newlyBreached) {
    env.NOTIFY_QUEUE.send({ event: 'inquiry.sla_breached', inquiryId: id });
  }
}
```

> 用 `NOTIFY_QUEUE` 复用现有 consumer。consumer 收到 `inquiry.sla_breached` 后查库 → 渲染 Slack 消息发出去。

### 6.3 每日 09:07 cron · `dailySlaDigest`
聚合查询：
```sql
SELECT COUNT(*) FILTER (WHERE sla_status='red')                AS breached_total,
       COUNT(*) FILTER (WHERE assigned_to IS NULL AND status='new') AS unassigned_new,
       COUNT(*) FILTER (WHERE status='new' AND created_at >= datetime('now','-1 day')) AS new_24h,
       AVG(CASE WHEN responded_at IS NOT NULL
                THEN (julianday(responded_at) - julianday(created_at)) * 24 * 60
                END) AS avg_response_minutes_7d
  FROM inquiries
 WHERE created_at >= datetime('now','-7 days');
```
渲染日报 → 发 `NOTIFY_QUEUE` event=`inquiry.daily_digest`。

---

## 7. 通知集成

复用现有 `workers/consumer/src/notification.ts`。在 consumer 处理函数里新增两个 case：

### 7.1 `inquiry.sla_breached`
```ts
case 'inquiry.sla_breached': {
  const inq = await fetchInquiry(env, msg.inquiryId);
  if (!inq) return;
  const webhookUrl = await readSetting(env, 'inquiry.notify.slack_webhook');
  if (webhookUrl) {
    await postSlack(webhookUrl, {
      text: `🔴 询盘 #${inq.id} 已逾期`,
      attachments: [{
        color: 'danger',
        fields: [
          { title: '客户', value: inq.customer_email, short: true },
          { title: '负责人', value: inq.assigned_to_name ?? '未分派', short: true },
          { title: '当前阶段', value: inq.status, short: true },
          { title: '逾期时长', value: humanizeDelta(inq.sla_due_at), short: true },
        ],
        actions: [{ type: 'button', text: '查看', url: `${env.PUBLIC_SITE_URL}/admin/inquiries/${inq.id}` }],
      }],
    });
  }
  const emailTarget = await readSetting(env, 'inquiry.notify.breach_email');
  if (emailTarget) {
    await env.EMAIL_QUEUE.send({ type: 'inquiry-breach', inquiryId: inq.id, to: emailTarget });
  }
}
```

### 7.2 `inquiry.assigned` & `inquiry.daily_digest`
类似模板。日报渲染成 Slack block kit + 当日 KPI 列表。

### 7.3 邮件模板新增
在现有 email 渲染处（`workers/consumer/src/notification.ts` 中的模板分支）新增：
- `inquiry-breach`：逾期通知（管理员收件）
- `inquiry-daily-digest`：日报（管理员收件）
- `inquiry-assigned`：被分派通知（销售收件）

模板内容朴素：标题 + 关键字段表格 + CTA 按钮。无需 HTML 模板系统（M9 EDM 才做）。

---

## 8. 测试策略

### 8.1 Vitest 单元测试（新增 `src/lib/inquiry-sla.test.ts`）
```ts
describe('computeSlaDueAt', () => {
  it('returns null for closed/spam status', () => { ... });
  it('adds correct hours per stage', () => { ... });
});

describe('computeSlaStatus', () => {
  it.each([
    [60, 50, 60, 'green'],   // 1h 阈值, 50% yellow, 60min 剩 → green
    [60, 50, 25, 'yellow'],  // 25min 剩 < 30min → yellow
    [60, 50, -5, 'red'],     // 已逾期 → red
  ])('hours=%i yellow_pct=%i remaining=%imin → %s', ...);
});

describe('pickAssignee', () => {
  it('returns first matching rule\'s userId', async () => { ... });
  it('round-robins team members via KV pointer', async () => { ... });
  it('skips team with no members', async () => { ... });
  it('returns null when no rule matches', async () => { ... });
});

describe('matchesWhen', () => {
  it('matches single field equality', () => { ... });
  it('AND-joins multiple fields', () => { ... });
  it('returns true for empty when{}', () => { ... });
});
```

### 8.2 集成测试（miniflare + D1）
```ts
describe('PATCH /api/admin/inquiries/:id/status', () => {
  it('sets responded_at on first transition out of new', async () => {
    const id = await createInquiry();
    await api.patch(`/api/admin/inquiries/${id}/status`, { status: 'processing' });
    const row = await db.first(`SELECT responded_at FROM inquiries WHERE id=?`, id);
    expect(row.responded_at).not.toBeNull();
  });

  it('does NOT overwrite responded_at on later transitions', async () => {
    const id = await createInquiry();
    await api.patch(`/api/admin/inquiries/${id}/status`, { status: 'processing' });
    const t1 = (await db.first(...)).responded_at;
    await sleep(1100);
    await api.patch(`/api/admin/inquiries/${id}/status`, { status: 'quoted' });
    const t2 = (await db.first(...)).responded_at;
    expect(t2).toBe(t1);
  });
});

describe('GET /api/admin/inquiries/kanban', () => {
  it('groups entries by status and returns counts', async () => { ... });
  it('respects assignedTo filter', async () => { ... });
  it('caps closed column at 20', async () => { ... });
});
```

### 8.3 Playwright E2E（新增 `e2e/inquiry-kanban.spec.ts`）
```ts
test('kanban view: drag card from new to processing', async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto('/admin/inquiries?view=kanban');
  const card = page.locator('[data-inquiry-card][data-status="new"]').first();
  const target = page.locator('[data-kanban-column="processing"]');
  await card.dragTo(target);
  await expect(card).toHaveAttribute('data-status', 'processing');
});

test('sla badge updates color when deadline approaches', async ({ page }) => {
  // 创建一条 1h 阈值的询盘并把 last_activity_at 拨到 55 分钟前
  await seedInquiry({ minutesAgo: 55 });
  await loginAsAdmin(page);
  await page.goto('/admin/inquiries?view=list');
  await expect(page.locator('[data-sla-status="yellow"]').first()).toBeVisible();
});

test('manual assign updates assignee column instantly', async ({ page }) => { ... });
test('breach badge shows correct count', async ({ page }) => { ... });
```

### 8.4 手工 QA 清单
- [ ] 新建询盘 → 自动分派规则命中默认轮询
- [ ] 在两个销售账号下分别看 `?assignedTo=me` 各自看到自己的卡片
- [ ] SLA 阈值改成 1 分钟 → 刷新 5 分钟内出现红色
- [ ] 强制触发 cron（用 `wrangler triggers cron`）→ Slack 收到逾期消息
- [ ] 拖拽卡片到下一列 + 看 `responded_at` 落库
- [ ] 后台改阈值 + "立即重算" → 看板立刻刷新

---

## 9. MVP→Full 三级切片

### 9.1 切片 A：MVP（4 人日，先上）
**目标**：销售能看到 SLA 灯 + 知道哪些逾期 + 有 Slack 告警。

包含：
- [ ] 迁移 `0009_inquiry_sla.sql` + 种子配置
- [ ] `inquiry-sla.ts` 模块（computeSlaDueAt / computeSlaStatus / recomputeSla）
- [ ] `markFirstResponseIfNeeded` 挂接到 status/messages/notes
- [ ] 增强 GET 列表 API（带 SLA 字段）
- [ ] 列表视图新增 SLA 列 + 负责人列（不带切换分派下拉，先只读）
- [ ] 顶部"全部 / 我的 / 未分派"过滤
- [ ] 5 分钟 cron · 重算 SLA + 入队逾期事件
- [ ] Consumer 处理 `inquiry.sla_breached` → Slack webhook
- [ ] SLA 配置页（只编辑阈值，不动路由规则）
- [ ] Vitest 单测：computeSlaDueAt / computeSlaStatus
- [ ] Playwright：SLA 颜色显示用例

**不包含**：Kanban 视图、自动分派、配置 UI 中的路由规则编辑、日报。

**验收**：现有列表多 2 列 SLA + 负责人；改阈值后看板有反应；逾期 Slack 通知能发出。

### 9.2 切片 B：完整版（再加 2 人日）
- [ ] PATCH `/assign` + 列表视图分派下拉
- [ ] 自动分派模块（pickAssignee + 路由规则）
- [ ] 询盘创建时挂接 autoAssignNew
- [ ] Kanban 视图（含拖拽、按列分组）
- [ ] 详情页 SLA 横幅 + 时间线
- [ ] 每日 09:07 日报 cron

### 9.3 切片 C：可选增强（再加 2 人日）
- [ ] 工作时间感知（节假日 / 时区 / 非工作时间暂停 SLA 计时）
- [ ] 批量分派（列表勾选）
- [ ] 路由规则可视化编辑（含"测试规则"功能）
- [ ] 团队管理 UI
- [ ] SLA 周报 / 月报
- [ ] SLA 趋势图（Dashboard v2 提前）

---

## 10. 风险与遗留

| 风险 | 等级 | 缓解 |
|---|---|---|
| 5 分钟 cron 写入压力（如果总量 10k+ 询盘） | 中 | 只扫 status IN (new,processing,quoted)，预计 < 100 行；加 `WHERE sla_status != computed` 条件实际只写变更行 |
| `inquiries.id` 类型不一致（见 §2.2） | 高 | 切片 A 前必须先修代码或 schema；否则 PATCH `/:id` 路由的 parseInt 与实际 UUID 不匹配 |
| Slack webhook 配置缺失导致告警静默 | 中 | 切片 A 上线前在配置页提示"未配置 webhook"；首次部署日报会包含本周累计逾期数 |
| 销售跨时区误报红灯 | 中 | 切片 C 处理；切片 A/B 配 readme 说明阈值按客户时区还是公司时区 |
| 自动分派把所有询盘分给同一个人（团队为空时） | 中 | `pickAssignee` 跳过空团队 → 走默认规则；默认规则为空时仍 unassigned，UI 显示 |
| 与未来 M6 Lead Scoring 字段冲突 | 低 | M5 字段都在 inquiries 表；M6 单独表，不冲突 |
| 与 v4.0 阶段 6 features 迁移冲突 | 低 | 文件路径选 `src/lib/inquiry-sla.ts`，迁移时整块搬到 `features/inquiry/sla/` |

---

## 11. 验收清单

### 11.1 功能
- [ ] 后台列表显示 SLA 列（红/黄/绿）+ 负责人列
- [ ] Kanban 视图四列展示 + 拖拽改状态
- [ ] 自动分派规则可配置 + 询盘提交时生效
- [ ] 手动改派 / 取消分派可用
- [ ] 首次响应时间自动落库且不重写
- [ ] SLA 配置页可改阈值 + 立即重算
- [ ] 逾期触发 Slack（webhook 已配时）+ 邮件（地址已配时）
- [ ] 每日日报按时发送

### 11.2 数据
- [ ] 旧询盘（无 `last_activity_at`）迁移后不会全部翻红
- [ ] 改状态后 `sla_due_at` 立即更新
- [ ] `inquiry_assignments` 表记录每次分派 + 原因

### 11.3 性能
- [ ] 列表 API P95 < 200ms（含 SLA 计算字段）
- [ ] Kanban API P95 < 300ms（一次返回四列）
- [ ] 5 分钟 cron 单次执行 < 5s（10k 询盘量级）

### 11.4 工程
- [ ] Vitest 行覆盖 inquiry-sla.ts ≥ 80%
- [ ] 至少 3 个 Playwright 用例通过
- [ ] 所有新 API 在 `inquiry-routes.ts` 内，无新文件散落
- [ ] `inquiry-schemas.ts` 包含所有新 Zod schema
- [ ] readme.md §8 增加"询盘 SLA"小节

### 11.5 文档
- [ ] 新建 `docs/runbook/inquiry-sla.md`：如何调阈值 / 如何修复误判 / 如何禁用 cron
- [ ] ADR：为什么选 cached `sla_status` 列而不是实时计算（见 §2.1 注释）

---

## 12. 实施顺序建议

```
Day 1 上午:
  - 修 inquiries.id 类型不一致（先决条件）
  - 写迁移 0009_inquiry_sla.sql + 种子
  - 跑本地 npm run db:migrate:local 验证

Day 1 下午:
  - 写 inquiry-sla.ts（compute* + recomputeSla + 单测）

Day 2:
  - 增强 GET 列表 API + PATCH /status 行为变更
  - 改 InquiryList.tsx 添 SLA + 负责人列
  - 写 InquirySlaBadge.tsx 共享组件

Day 3:
  - 加 5 分钟 cron + recomputeSlaBatch
  - 接入 consumer.notification 的 inquiry.sla_breached 分支
  - 配置页（仅阈值编辑）

Day 4:
  - Playwright SLA 用例
  - readme + runbook
  - 本地 + preview 端到端 QA → 切片 A 上线

后续 2 人日按需切片 B/C
```

---

## 13. 与 v4.0 重构的对接

v4.0 完成 features 迁移后，本 spec 涉及的文件按下表重新落点（**改名 + 移动，不动逻辑**）：

| 当前路径 | v4.0 目标路径 |
|---|---|
| `src/lib/inquiry-routes.ts` | `src/features/inquiry/routes.ts` |
| `src/lib/inquiry-schemas.ts` | `src/features/inquiry/schemas.ts` |
| `src/lib/inquiry-sla.ts`（本 spec 新增） | `src/features/inquiry/sla.ts` |
| `src/components/admin/InquiryKanban.tsx` 等 | `src/features/inquiry/admin/Kanban.tsx` 等 |
| 5 分钟 cron handler | `src/core/scheduler/handlers/inquiry-sla.ts` |
| Consumer notification 分支 | `workers/consumer/src/handlers/inquiry-sla.ts` |

事件部分（v4.0 阶段 3 EventBus 完成后）：
- 当前手工调用 `markFirstResponseIfNeeded` / `touchActivity` 改为订阅 `inquiry.message.created` / `inquiry.status.changed` / `inquiry.note.created` 事件
- `recomputeSla` 仍保留为公共函数，但触发点由事件总线统一调度
