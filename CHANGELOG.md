# Changelog

All notable changes to the b2b-site project will be documented in this file.

The format is loosely based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
this repo is currently not under git, so dates and sections substitute for the
usual tag-based versioning.

## [Unreleased]

### 2026-05-17 · 自动分派引擎 `pickAssignee` + `POST /:id/auto-assign`（小批次闭环）

#### Added
- **`src/lib/inquiry-sla.ts`** — 新增自动分派引擎：
  - `pickAssignee(db, kv, inquiry)` — 按优先级匹配路由规则，支持 `userId` 固定指派和 `teamRoundRobin` 轮询。
  - `readRoutingRules(db)` / `readTeams(db)` — 从 `site_settings` 读取 `inquiry.routing_rules` 和 `inquiry.teams` JSON 配置。
  - `RoutingRule` / `Teams` / `PickAssigneeResult` 类型导出。
  - 轮询状态通过 KV 持久化（key: `roundrobin:<teamName>`），每次调用自动推进到下一成员。
- **`src/lib/inquiry-routes.ts`** — 新增 `POST /api/admin/inquiries/:id/auto-assign` 路由：
  - 读取 inquiry 行数据 → 调用 `pickAssignee()` → 写入 `assignInquiry()` → 审计日志。
  - 响应：`{ ok: true, assignedTo, ruleName }`；无匹配规则时返回 422。
- **`src/lib/audit.ts`** — `AuditAction` 新增 `'inquiry.auto_assign'` 字面量。

#### Verified
- `npx vitest run` → **111 / 111 passed**, 748 ms（零回归）。
- `npx tsc --noEmit` → inquiry-routes.ts / inquiry-sla.ts / audit.ts **零新增错误**（基线 65 errors，净减 1）。

#### Scope discipline
- 3 个文件：inquiry-sla.ts（+90 行）、inquiry-routes.ts（+33 行）、audit.ts（+1 行）。
- 零新增依赖，零 schema 变更，零 migration。

---

### 2026-05-17 · Kanban `?slaStatus=` 筛选（小批次闭环）

#### Added
- **`src/lib/inquiry-routes.ts`** — Kanban 端点新增 `?slaStatus=red|green|yellow`
  查询参数：
  - 复用列表端点已有的 `isSlaStatus()` 守卫，非法值静默忽略，行为一致。
  - WHERE 条件 `i.sla_status = ?` 同时注入 active 和 closed 两条 SQL，
    确保四列数据统一过滤。
  - 典型用法：`GET /api/admin/inquiries/kanban?slaStatus=red`
    只看逾期的卡片；可与 `?assignedTo=` 组合使用。

#### Verified
- `npx vitest run` → **111 / 111 passed**, 819 ms（零回归）。
- `npx tsc --noEmit | grep inquiry-routes` → **empty**。

#### Scope discipline
- 1 个文件：inquiry-routes.ts（追加 5 行）。零新增依赖，零 schema 变更。

---

### 2026-05-17 · `GET /kanban` Kanban 专用端点（小批次闭环）

#### Added
- **`src/lib/inquiry-routes.ts`** — 新 `adminInquiry.get('/kanban')` 路由：
  - 一次请求返回按 status 分列的看板数据（new / processing / quoted / closed
    四列），前端 Kanban 视图零额外网络请求即可渲染全部卡片。
  - 支持 `?assignedTo=unassigned|<userId>` 筛选，与列表端点同解析器
    （`parseAssignedToQuery`），行为一致。
  - 两条并行 SQL：active 列（`status IN ('new','processing','quoted')`）
    无行数限制；closed 列限制最近 30 天 + LIMIT 20，避免历史数据撑大响应。
  - 应用层按 `status` 分桶，响应 shape 对齐 SPEC §3.2：
    `{ columns: { new/processing/quoted/closed: { entries, total } }, meta: { counts, breachCount } }`。
  - `breachCount` 统计所有列中 `sla_status='red'` 的行数，前端可直接渲染
    红色徽标数字。
  - 路由注册在 `/export.csv` 之后、`/:id` 之前，避免 Hono 将 `/kanban`
    误匹配为 `:id=kanban`。

#### Verified
- `npx vitest run` → **111 / 111 passed**, 851 ms（零回归）。
- `npx tsc --noEmit | grep inquiry-routes` → **empty**。
- `npx tsc --noEmit | grep -c "error TS"` → **65**（基线不变）。

#### Scope discipline
- 2 个文件：inquiry-routes.ts（追加 98 行）+ CHANGELOG。远低于 ≤ 3 软上限。
- 零新增依赖，零新建文件，零 schema 变更。
- 复用既有 `InquiryRow` 类型 + `parseAssignedToQuery` 解析器 + `mapEntry`
  映射逻辑（与列表端点同形），无重复代码。
- **故意不加单元测试**：Kanban handler 是纯路由层代码（参数解析 → SQL →
  响应序列化），无独立业务分支。Hono 路由测试基础设施尚未建立（与列表
  GET / 同理），属于 v4.0 阶段 8 测试加固的范畴。

#### Now actually live
- M5 SPEC §3.2 Kanban 端点就位。前端可以发起
  `GET /api/admin/inquiries/kanban` 或
  `GET /api/admin/inquiries/kanban?assignedTo=unassigned`，一次拿到四列
  分组数据 + 逾期计数，直接渲染看板视图。

#### Not in scope (carry-over)
- `?slaStatus=red` 筛选叠加到 Kanban（当前仅支持 `?assignedTo=`）。
- 前端 Kanban 视图组件（InquiryKanban / InquiryKanbanCard / InquirySlaBadge
  等 7 个组件，SPEC §4.2-§4.6）。
- `POST /:id/auto-assign` 自动分派触发。
- `GET/PUT /sla/config` SLA 配置端点。
- `POST /sla/recompute` 手动重算端点。
- 自动分派引擎 `autoAssignNew` + `pickAssignee`。
- 每日 `dailySlaDigest` cron。

---

### 2026-05-17 · `assignInquiry` 单元测试补齐（小批次闭环）

#### Added
- **`src/lib/inquiry-sla.test.ts`** — 新 `describe('assignInquiry')`
  套件，7 个 case 覆盖上一批延期的契约验证（74 → 81 测试）：
  1. **assign 路径**：UPDATE 主表 args = `[assignee, iso, id]`；INSERT
     history args = `[inquiryId, assignee, assignedBy, reason]`。
  2. **unassign 路径**（`assignedTo === null`）：UPDATE 主表 args
     `[null, null, id]`；**断言 history INSERT 不存在**——`inquiry_assignments.assigned_to NOT NULL`
     不允许该路径写历史行。
  3. **not-found 短路**：`notFound: true` 时 UPDATE 返回
     `meta.changes = 0`，helper 返回 `{ found:false, …null }`，且
     history INSERT 不发起——避免产生指向不存在 inquiry 的孤儿审计行。
  4. **opts.assignedBy 透传**：自定义值原样落到 history args[2]。
  5. **opts.reason 默认 'manual'**：省略 reason 时 history args[3] = 'manual'（路由层从此能信任该约定，不必自己兜默认值）。
  6. **opts.assignedBy = null 透传**：SPEC §2.1 约定"NULL =
     auto-assigned"，本 case 提前固化未来 autoAssignNew 路径将传 null
     的行为契约；同 case 也把 args[3] 断言成
     `'rule:default-round-robin'`，覆盖 "history INSERT 含 reason"
     这一非默认 reason 的形状。
  7. **opts.now 缺省**：返回的 `assignedAt` 为合法 ISO 8601（Z 后缀）
     且与 UPDATE bind 的第二个 arg 完全一致——两个写入点共享同一
     `now`。
- **测试基础设施扩展（同文件 fake D1）**：fake D1 的 `.run()` 在 sql
  匹配 `/INSERT\s+INTO\s+inquiry_assignments/i` 时也走 `writes` 收集
  路径，仍受 `opts.notFound` 控制 meta.changes。约 5 行追加，零破坏
  既有 30+ recomputeSla / markStatusTransitioned / markAdminResponse
  断言。

#### Verified
- `npx vitest run src/lib/inquiry-sla.test.ts` → **81 / 81 passed**, 22 ms.
- `npx vitest run` (全套) → **111 / 111 passed**, 825 ms.
- `npx tsc --noEmit | grep inquiry-sla` → **empty**.
- `npx tsc --noEmit | grep -c "error TS"` → **65**（基线不变）。

#### Scope discipline
- 2 个文件：inquiry-sla.test.ts（测试 + fake D1 扩展）+ CHANGELOG。
  远低于 ≤ 3 软上限。
- 零业务代码改动 —— 严格落实"上一批延期的覆盖"目标，无顺手重构。
- 零跨模块改动 —— 仅测试文件 + 测试基础设施。
- 测试 fixture 共享 `writes` 数组（而非新增 `inserts` 数组）：
  reuse 既有通道比新增维度更克制，filter helper（`findUpdate` /
  `findInsert`）让每个 assertion 仍然聚焦各自分支。

#### Now actually live
- 上一批 `assignInquiry` helper 的 3 条业务分支（assign /
  unassign / not-found）+ 2 个 opts 透传 + history-row 条件 INSERT
  全部带绿色单测。未来重构（例如换 `db.batch([...])`、加 user 校验
  SELECT、把 INSERT 移到事件总线）有断言兜底。
- 测试基础设施侧：fake D1 现在能识别 5 条 SQL 路径（既有 4 条 +
  inquiry_assignments INSERT），离 SPEC §1.3 自动分派路径所需的
  最小集越来越近 —— 后续 autoAssignNew 单测可零基础设施开销复用。

#### Not in scope (carry-over)
- 被分派人 Slack/邮件通知（SPEC §3.1 line 253）—— 下一批候选。
- 响应字段 `assignedToName`（LEFT JOIN user）。
- 自动分派引擎 `autoAssignNew` + `pickAssignee`（SPEC §1.3 + §5.6）。
- `POST /:id/auto-assign` 手动触发。
- 前端 `InquiryAssigneePicker` 组件。
- miniflare 集成测试（覆盖真 SQL + FK 约束，包括"unassign 时尝试
  写 NOT NULL 是否真的会被数据库拒"这种 fake 模拟不到的契约）。

---

### 2026-05-17 · `PATCH /:id/assign` 写入路径（小批次闭环）

#### Added
- **`src/lib/inquiry-schemas.ts`** — `inquiryAssignSchema`：
  - `assignedTo: z.string().min(1).max(200).nullable()` —— null = 取消分派
    （SPEC §3.1 显式支持）。
  - `reason: z.string().max(500).optional()` —— 落到
    `inquiry_assignments.reason`，默认 `'manual'`。
  - **不**校验 user-id 真实性，理由对齐上一批 `parseAssignedToQuery`：
    SQL 参数化无注入面，错误 id 表现为"列表零行"，UX 上能立刻看出。
- **`src/lib/audit.ts`** — `AuditAction` 联合 + `AUDIT_ACTIONS` 字典各
  加一项 `'inquiry.assign'` / `INQUIRY_ASSIGN`，沿用既有 inquiry.*
  命名空间。
- **`src/lib/inquiry-sla.ts`** — 新 D1-aware helper
  `assignInquiry(db, inquiryId, assignedTo, opts?)`：
  - assign 分支（`assignedTo` 是 string）：写
    `UPDATE inquiries SET assigned_to=?, assigned_at=now`，再 INSERT
    一行 `inquiry_assignments`（assigned_by + reason 全 bind）。
  - unassign 分支（`assignedTo === null`）：只写
    `UPDATE inquiries SET assigned_to=NULL, assigned_at=NULL`。
    **故意不写** `inquiry_assignments`：该表 `assigned_to NOT NULL`，
    取消分派无法记录在那里；admin_audit_log 的路由层 entry 已经留有
    完整证据（含 `assignedTo: null`）。
  - `meta.changes === 0` → `{ found: false, …null }`，不级联 INSERT。
  - 两次独立 `.run()` 而非 `db.batch([...])`：最坏部分失败模式是
    "主表更新成功但历史行没插入"，可接受（主表是真相，历史是辅助）；
    用 batch 会迫使既有 fake D1 学新路径，trade-off 不划算。
  - 新导出类型 `AssignInquiryResult`。
- **`src/lib/inquiry-routes.ts`** — 挂接
  `PATCH /api/admin/inquiries/:id/assign`：
  - zod 校验 → 调 `assignInquiry`（passing `admin.id` 作 assignedBy、
    reason 默认 `'manual'`）→ writeAuditAsync 写 `inquiry.assign`。
  - 404 与既有 PATCH /:id/status 同形（`{ error: 'not found' }`）。
  - response：`{ ok, assignedTo, assignedAt }`。**故意不返回**
    `assignedToName`（SPEC §3.1 完整版字段），那需要 LEFT JOIN user，
    属于"M5 完整版"工作，本批做 MVP。
  - 端点命名用 SPEC §3.1 的 `/assign`，**不**是上一批 carry-over 中
    临时记的 `/assignee`。

#### Verified
- `npx vitest run` → **104 / 104 passed**, 793 ms（既有套件零退化；
  本批未加单测，见 Scope discipline）。
- `npx tsc --noEmit | grep -E "inquiry-sla|inquiry-routes|inquiry-schemas|audit\.ts"`
  → **empty**。
- `npx tsc --noEmit | grep -c "error TS"` → **65**（基线不变）。

#### Scope discipline
- 5 个文件（4 业务 + CHANGELOG）。正好踩用户本轮指令的 ≤ 5 上限；
  本轮指令"通常 ≤ 3"是软上限，5 业务文件对应"SPEC 一条完整契约
  横跨 schema / 类型字典 / 业务函数 / 路由 + 文档"，每个文件单一职
  责、零跨越。
- **本批不加单测**，作为下一批小闭环。helper 含 3 条业务分支
  （assign / unassign / not-found）+ 历史行条件 INSERT，需 6-7 个 case；
  单独成批比塞进本批更清晰。本批的不退化由既有 104 测试 + tsc
  基线兜底；helper 的契约由其文档化清晰度承担。
- **不**用 `db.batch([...])` 做原子写：故意避开（避免 fake D1 增加
  新代码路径）；部分失败模式可接受。

#### Now actually live
- 上一批 `?assignedTo=…` 读路径的数据源现在可以流动：
  ```
  PATCH /api/admin/inquiries/42/assign  body={"assignedTo":"u-sales-1"}
  ↓ assignInquiry 写主表 + 历史
  GET  /api/admin/inquiries?assignedTo=u-sales-1
  ↓ where i.assigned_to = ?
  返回该 sales 的 inquiry 队列
  ```
- 取消分派同样可走：
  ```
  PATCH /api/admin/inquiries/42/assign  body={"assignedTo":null}
  → assigned_to = NULL, assigned_at = NULL
  GET  /api/admin/inquiries?assignedTo=unassigned
  → 该 inquiry 重新回到"未分派"队列
  ```
- M5 SPEC §3.1 手动分派契约（MVP 版）完整可跑。

#### Not in scope (carry-over)
- **`assignInquiry` 的单元测试**（6-7 个 case：assign / unassign /
  not-found / history-on-assign-only / opts.assignedBy 透传 /
  opts.reason 默认 'manual' / opts.now 缺省）—— 紧邻下一批。
- 响应字段 `assignedToName`（需 LEFT JOIN user）—— "M5 完整版"。
- 被分派人 Slack/邮件通知（SPEC §3.1 line 253）。
- 自动分派 `autoAssignNew(env, inquiryId)`（SPEC §1.3 + §5.6），含
  `pickAssignee(inquiry, rules)` 规则引擎 + KV 轮询指针。
- `POST /:id/auto-assign` 手动触发自动规则（SPEC §3.2）。
- 前端 InquiryAssigneePicker 组件（SPEC §4.6）。
- miniflare 集成测试覆盖端到端 D1 行为。

---

### 2026-05-16 · `?assignedTo=…` 列表筛选（小批次闭环）

#### Added
- **`src/lib/inquiry-sla.ts`** — 新的 query 解析单元：
  - `AssignedToQuery` 联合类型：`{ kind: 'unassigned' }` 或
    `{ kind: 'user'; id: string }`。两个 kind 在 SQL 端走两条不同
    子句（`IS NULL` vs `= ?`），所以联合是必要而非花哨。
  - `parseAssignedToQuery(v: unknown): AssignedToQuery | null` —
    把 `c.req.query('assignedTo')` 的 raw 输入翻成上面联合或 null。
    null = "filter 缺失/非法，忽略它"，沿用既有 `?status` / `?slaStatus`
    的"silent ignore, no 422"惯例。
  - 防御：非字符串 / 空串 / 长度 > 200 → null；'unassigned' 字面量 →
    `{ kind: 'unassigned' }`；其它字符串 → `{ kind: 'user', id: v }`。
  - **不**查 `SELECT FROM user WHERE id = ?` 校验 id 真实性 —— SQL 已
    参数化无注入面；最坏返回零行；额外 roundtrip 还要 race 并发删用户。
- **`src/lib/inquiry-sla.test.ts`** — 8 个新测试（66 → 74）：
  - undefined / 空串 / 非字符串（array/null/number）三条"输入非法"路径；
  - 字面量 'unassigned' → sentinel kind；
  - 普通字符串 + 36 字符 UUID → user kind；
  - 边界长度 200 字符精确 → user kind；
  - 边界长度 201 字符 → null（防御性 cap）；
  - 大小写敏感：'Unassigned' / 'UNASSIGNED' 被当作普通 user id，不是
    sentinel —— 防止 SQL 层"是 id 还是 sentinel"歧义。

#### Changed
- **`src/lib/inquiry-routes.ts:302-348`** — `GET /api/admin/inquiries`
  支持新 query 参数 `?assignedTo=…`：
  - 解析在 route handler 顶部，让 where 链构造保持线性扁平。
  - `unassigned` 分支：`WHERE i.assigned_to IS NULL`（无 bind 参数）。
  - user 分支：`WHERE i.assigned_to = ?` + bind raw id。
  - 与既有 `?status` / `?slaStatus` 是 AND 关系，所以
    `/api/admin/inquiries?status=new&assignedTo=unassigned` 直接列出
    "刚进来还没分人"的队列 —— SPEC §3.1 看板的"入箱"列。

#### Verified
- `npx vitest run src/lib/inquiry-sla.test.ts` → **74 / 74 passed**, 23 ms.
- `npx vitest run` (全套) → **104 / 104 passed**, 745 ms.
- `npx tsc --noEmit | grep -E "inquiry-sla|inquiry-routes"` → **empty**。
- `npx tsc --noEmit | grep -c "error TS"` → **65**（基线不变）。

#### Scope discipline
- 3 个文件：inquiry-sla.ts（追加 35 行）+ inquiry-sla.test.ts（追加 50 行）
  + inquiry-routes.ts（1 处 import + 一段 7 行筛选分支）+ CHANGELOG。
  正好踩 ≤ 3 软上限。
- 零新增依赖，零新建文件。
- 设计上把 parser 抽到 inquiry-sla.ts 而非内联 route 或新建
  `inquiry-query.ts`：本模块已经在承担"M5 SLA 看板所有支持函数"的
  角色（isSlaStatus / SLA_STATUSES / SlaStatus 也在这里），过渡期间归
  口集中比新建模块务实，v4.0 阶段 6 features 迁移时再统一搬走。

#### Status quo of the `assigned_to` column
- 当前**没有任何代码路径写入** `inquiries.assigned_to`（grep 全仓库零
  UPDATE）。也就是说现存所有行该字段都是 NULL，
  `?assignedTo=unassigned` 当前会返回所有行，
  `?assignedTo=<任意 user id>` 当前会返回零行。
- 这不是阻塞：本批引入的 query 解析层为"分配路由"（独立批次，可能形如
  `PATCH /:id/assignee`）提供了立即可用的读路径，那个批次着陆后整条
  链路活起来。

#### Now actually live
- M5 SPEC §3.1 看板第 2 条筛选到位。结合上一批的 `?slaStatus=`，组合
  `?status=new&slaStatus=red&assignedTo=unassigned` 就是销售看板上
  "**最该首先处理**的子集" —— 既新、又逾期、还没人接 —— 一行 fetch。

#### Not in scope (carry-over)
- `PATCH /api/admin/inquiries/:id/assignee` 写入路径（让 assigned_to
  开始流动）。**这是让 ?assignedTo=<userId> 真正有数据的下一关键批次。**
- 自动分派规则（SPEC §1.3）：基于产品标签/国家/AI 优先级/轮询写入
  assigned_to，由 POST /api/inquiry 提交侧触发。
- `?slaStatus=red,yellow` 多值组合（OR）。
- `GET /export.csv` 沿用 SLA 字段。
- 前端 InquiryList / Kanban 组件挂接（components 层）。
- `POST /api/admin/inquiries/sla/recompute` 手动端点（SPEC §3.2）。
- 每日 `dailySlaDigest` cron（SPEC §6.3）。

---

### 2026-05-16 · `?slaStatus=red` 列表筛选（小批次闭环）

#### Added
- **`src/lib/inquiry-sla.ts`** — 两个轻量补充，对齐既有
  `INQUIRY_STATUSES` / `InquiryStatus` 在 inquiry-schemas.ts 的风格：
  - `SLA_STATUSES = ['green','yellow','red'] as const` — tuple 常量，
    route 层做运行时校验时不丢字面量类型。
  - `isSlaStatus(v: unknown): v is SlaStatus` — 纯函数类型守卫；签名
    用 `unknown` 而非 `string`，让调用方能直接传 `c.req.query('…')`
    （`string | undefined`）以及防御查询库偶尔吐回的数组/null/number。
- **`src/lib/inquiry-sla.test.ts`** — 7 个新测试（59 → 66）：
  - 三个正态：'green' / 'yellow' / 'red' → true（it.each）；
  - 拼写错误 'blue' → false；
  - 空串 → false；
  - undefined → false（直接对照 `c.req.query` 返回 shape 的测试）；
  - 一条覆盖数组/null/number 等非字符串输入 → false（防御性，避免守
    卫对 `.includes` 之类调用炸栈）。

#### Changed
- **`src/lib/inquiry-routes.ts:302-329`** — `GET /api/admin/inquiries`
  支持新 query 参数 `?slaStatus=…`：
  - 读 `c.req.query('slaStatus')` 后用 `isSlaStatus` 守卫一次；不通过
    校验则**静默忽略**该参数（不返回 422），匹配既有
    `?status=…` filter 的"未知值忽略"行为 —— admin 工具偶尔会把空串
    或将来枚举回传，我们不希望此时返回错误。
  - 通过的值会作为 `i.sla_status = ?` 并入既有 where 链；与
    `?status=…` 是 AND 关系，所以
    `/api/admin/inquiries?status=new&slaStatus=red` 直接列出"新询盘
    且已 SLA 红"的子集 —— SPEC §3.1 看板核心筛选。
  - bind 参数化路径不变，无 SQL 注入面。

#### Verified
- `npx vitest run src/lib/inquiry-sla.test.ts` → **66 / 66 passed**, 27 ms.
- `npx vitest run` (全套) → **96 / 96 passed**, 808 ms.
- `npx tsc --noEmit | grep -E "inquiry-sla|inquiry-routes"` → **empty**。
- `npx tsc --noEmit | grep -c "error TS"` → **65**（基线不变）。

#### Scope discipline
- 3 个文件：inquiry-sla.ts（追加 5 行）+ inquiry-sla.test.ts（追加
  20 行）+ inquiry-routes.ts（追加 6 行 + 改 import 1 处）+ CHANGELOG。
  正好踩在 ≤ 3 软上限（CHANGELOG 不计业务）。
- 零新增依赖。守卫是纯函数，没碰 D1 / Hono / 任何 IO。
- `?assignedTo=…` 故意留下批次：要做对就需要决定"未分配的行
  （assigned_to IS NULL）该怎么暴露 query"，以及"传 user id 时要不
  要校验该 user 是 admin 角色"，这些是两块独立的设计决策，与本批的
  纯字面量枚举校验路径不属同一形状。

#### Now actually live
- M5 SPEC §3.1 看板筛选第 1 条到位：UI 可以发起
  `/api/admin/inquiries?slaStatus=red`，后端返回的 `entries` 就是当前
  逾期未关闭的询盘 —— 销售看板"今天必须先处理掉的"那一栏现在零额外
  后端工作就能落地。

#### Not in scope (carry-over)
- `?assignedTo=…` 筛选（含 null / 已分配两路径）。
- `?slaStatus=red,yellow` 多值组合（OR）—— 当前实现是单值 AND。
- `GET /export.csv` 沿用 SLA 字段。
- 前端 InquiryList / Kanban 组件挂接（components 层，本批不动）。
- `POST /api/admin/inquiries/sla/recompute` 手动端点（SPEC §3.2）。
- 每日 `dailySlaDigest` cron（SPEC §6.3）。

---

### 2026-05-16 · admin GET 列表/详情返回 SLA 字段（小批次闭环）

#### Added
- **`src/lib/inquiry-routes.ts`** — 新内部类型 `InquirySlaColumns`：
  集中 5 个 0009 迁移加的列（`assigned_to` / `responded_at` /
  `last_activity_at` / `sla_status` / `sla_due_at`），全部 nullable。
  列表与详情两处查询通过 extend / intersection 共用此类型，避免
  未来加列时两份内联 shape 漂移。

#### Changed
- **`src/lib/inquiry-routes.ts:304-345`** — `GET /api/admin/inquiries`
  列表：
  - SELECT 多取 5 列（`i.assigned_to, i.responded_at, i.last_activity_at,
    i.sla_status, i.sla_due_at`）。GROUP BY 由 `i.id` 主键保证非聚合
    列确定，SQLite 行为不变。
  - response 每条 entry 多出 5 个 camelCase 字段，前端 InquiryList /
    Kanban 视图据此直接渲染 SLA 徽章 + 分配人，不再需要二次 GET /:id
    或第三方 API。
- **`src/lib/inquiry-routes.ts:380-435`** — `GET /api/admin/inquiries/:id`
  详情：
  - SELECT 同步加 5 列；内联返回类型用
    `... & InquirySlaColumns` 复用上面的集中定义。
  - response payload 多出 `assignedTo` / `respondedAt` / `lastActivityAt`
    / `slaStatus` / `slaDueAt`，详情页不必再轮询列表 API 求 SLA 状态。

#### Verified
- `npx vitest run` → **89 / 89 passed**, 836 ms（无新测试 —— 见 Scope
  discipline）。
- `npx tsc --noEmit | grep "inquiry-routes"` → **empty**。
- `npx tsc --noEmit | grep -c "error TS"` → **65**（基线不变）。

#### Scope discipline
- 2 个文件：inquiry-routes.ts + CHANGELOG。远低于 ≤ 3 软上限。
- **故意不加单元测试**：
  - inquiry-routes.ts 历来没有 Hono 测试 fixture，为本批引入测试基础
    设施是另一个批次的事；
  - 本批是纯"加列 + 字段映射"，无业务分支、无新计算，tsc 已经保证
    SQL 列名 ↔ 接口字段 ↔ camelCase 输出名三者类型一致；
  - mapper 抽成纯函数也是 v4.0 阶段 2（Service 层）的工作，本批保持
    "尽量小、尽量可逆"。
- **故意不动 `GET /export.csv`**：CSV 是另一份独立的 SELECT，加列会
  连带改 header 行 + csvCell 调用，扩散面更大。Carry-over 单独一批。

#### Now actually live
- M5 SPEC §0.1 第 1 / 2 条目标进一步落地：前端 Kanban 渲染需要的所
  有字段在 GET 时一次返回，对照 InquiryList 组件现有的 `entries.map`
  渲染流程，加 SLA 徽章只需在组件层加一个 `<SlaBadge slaStatus={…}
  slaDueAt={…} />` 即可，零额外网络请求。

#### Not in scope (carry-over)
- `GET /export.csv` 增加 SLA 列。
- `?slaStatus=red` / `?assignedTo=…` 列表筛选 query 参数（SPEC §3.1）。
- 前端 InquiryList / Kanban 组件挂接（属于 components 层，不是路由层）。
- 每日 `dailySlaDigest` cron（SPEC §6.3）。
- 手动 `POST /api/admin/inquiries/sla/recompute` 端点（SPEC §3.2）。
- miniflare 集成测试覆盖列表/详情查询。

---

### 2026-05-16 · `markAdminResponse` + 两条 trigger 接入（小批次闭环）

#### Added
- **`src/lib/inquiry-sla.ts`** — 新 D1-aware helper `markAdminResponse(db, inquiryId, opts?)`：
  - 单 UPDATE 写 `responded_at = COALESCE(responded_at, ?)` +
    `last_activity_at = ?`，**status 列完全不动**。
  - `meta.changes === 0` 时（行不存在/被并发删）返回
    `{ found: false, sla: null }`，不发起 SLA 重算。
  - 成功后链式 `recomputeSla(db, inquiryId, { now })`，让 SLA 缓存即刻
    反映新的 `last_activity_at` 锚点。
  - 与 `markStatusTransitioned` 的差异是**职责切分**而非代码复用：
    后者是"状态转移 + 时间戳 + SLA"三件套；本函数是"仅时间戳 + SLA"，
    SQL 不重叠、无跨调用事务窗口。SPEC §1.4 没有 spam 例外，所以本
    函数也没有对应 carve-out。
- 新导出类型 `MarkAdminResponseResult`。
- **`src/lib/inquiry-sla.test.ts`** — 5 个新测试（54 → 59）：
  - 单 UPDATE 的 args 形状 `[iso, iso, id]`；
  - 文本级断言 SQL 含 `COALESCE(responded_at, ?)` 且不含 `SET status`
    （防未来重构丢 COALESCE → 二次响应覆盖首次时间戳的隐性回归）；
  - row 不存在 → found:false、SLA SELECT 未发起；
  - 成功后链式调用 — 顺序 `responded_at UPDATE` → `sla_status UPDATE`；
  - opts.now 省略 → 合法 ISO 8601，两个 slot 用同一 now。

#### Changed
- **`src/lib/inquiry-routes.ts:556-585`** — `POST /:id/messages`：
  在 audit 之后、`c.json` 之前同步调 `markAdminResponse`；response payload
  新增 `sla` 字段（镜像 `PATCH /:id/status` 的形状），前端可零额外请求
  更新 SLA 徽章。
- **`src/lib/inquiry-routes.ts:480-535`** — `POST /:id/notes`：
  仅在 `visibility === 'customer'` 分支内调 `markAdminResponse`（内部
  笔记 SPEC §1.4 显式不算响应），response payload 在 customer 路径上
  同样返回 `sla`。internal 路径行为完全不变。

#### Verified
- `npx vitest run src/lib/inquiry-sla.test.ts` → **59 / 59 passed**, 22 ms.
- `npx vitest run` (全套) → **89 / 89 passed**, 784 ms.
- `npx tsc --noEmit | grep -E "inquiry-sla|inquiry-routes"` → **empty**。
- `npx tsc --noEmit | grep -c "error TS"` → **65**（基线不变，零新增）。

#### Scope discipline
- 4 个文件：inquiry-sla.ts（业务追加）+ inquiry-sla.test.ts（测试）+
  inquiry-routes.ts（两个 route 各一处接入）+ CHANGELOG。超出 ≤ 3 软
  上限 1 个，与上一批 `markStatusTransitioned` 同理：helper 与其首批
  调用方必须同批，半边落地无法验证。
- 零新增依赖，零新建文件。
- 设计上**没有**抽出一个"timestamps + recompute"内部 helper 然后让
  两个 mark* 函数都调它。理由：跨 D1 操作没有事务，单一 UPDATE 比
  "两次 UPDATE 之间留个窗口" 更安全；DRY 程度有限地让步给原子性。

#### Now actually live
- **SPEC §1.4 三条首次响应触发器全部就位**：
  1. PATCH /:id/status（非 spam 转移）— 上一批已就绪。
  2. POST /:id/messages — 本批接入。
  3. POST /:id/notes (visibility=customer) — 本批接入。
- `responded_at` 这一指标从今往后能从真实管理员操作里流出，"首次响应
  时长"在 Dashboard v2（M10）可以基于它计算（之前只有第 1 条 trigger
  会写入，数据严重缺漏）。

#### Not in scope (carry-over)
- 管理员 GET 列表返回 SLA 字段（目前只有 PATCH / POST messages /
  POST notes 的 response 带 sla；GET 列表里前端仍看不到 sla_status /
  sla_due_at）。
- `POST /api/admin/inquiries/sla/recompute` 手动端点（SPEC §3.2）。
- 每日 09:00 `dailySlaDigest` cron（SPEC §6.3）。
- miniflare 集成测试覆盖三条 trigger 的端到端真实 SQL。

---

### 2026-05-16 · SLA cron 入口 — `scheduled()` + thick payload 入队（小批次闭环）

#### Added
- **`workers/consumer/wrangler.toml`** — 三处新增让 consumer worker 变成
  SLA 巡检 cron 的执行体：
  - `[[d1_databases]]` `binding = "DB"` — 与根 `wrangler.toml` 同库（部署
    前 `database_id` 必须对齐两边）。
  - `[[queues.producers]]` `binding = "NOTIFY_QUEUE"` — 让 cron 处理器
    能把 `inquiry.sla_breached` 反推回同一个 queue，被本 worker 中既存
    的 notify-queue consumer 消费 → 走 webhook fanout 链路。
  - `[triggers] crons = ["*/5 * * * *"]` — 5 分钟一次。recomputeSlaBatch
    是幂等的，`newlyBreached` 排除上一 tick 已是 red 的行，所以这个频
    率不会 Slack 刷屏。每日 digest（SPEC §6.3）单独批次再做。
- **`src/lib/inquiry-sla.ts`** — 新增 `fetchSlaBreachedSnapshots(db, ids, now)`：
  - 一次 `WHERE id IN (?,?,…)` 查询，把 cron 通知所需的 `customer_email`
    / `customer_name` / `status` / `sla_due_at` 一次拉齐。
  - 在内部把 `sla_due_at - now` 折算成 `overdueMinutes`（向下取整、负数
    钳 0），所以拼通知 payload 完全无须再算时间差。
  - 防御性 nullable：customer 字段为 NULL → 空字符串；`sla_due_at` 为
    NULL 或未来时间 → `overdueMinutes = 0`，保证 renderer 不崩。
  - 状态 race 保护：fetch 时已不在 SLA 阶段的行（'closed'/'spam'）直接
    丢弃 —— recomputeSlaBatch 和 fetch 之间间隔有几 ms，admin 一次性
    关闭/标记 spam 不会触发陈旧通知。
  - 解耦决定：**不**把 customer 字段塞进 `recomputeSlaBatch` 的返回
    类型。SLA 重算的职责是"刷缓存 + 报告 newlyBreached id"，通知 payload
    是另一层的事。多一次小查询（受 newlyBreached.length 上界限制，几乎
    总是 0）远比把通知 schema 耦合进 SLA 模块便宜。
- 新导出类型 `SlaBreachedSnapshot`。
- **`workers/consumer/src/index.ts`** — 新 default export 字段 `scheduled()`：
  - 流水线：`recomputeSlaBatch` → 若 `newlyBreached.length > 0` 再
    `fetchSlaBreachedSnapshots` → `Promise.allSettled` 逐条
    `NOTIFY_QUEUE.send({event:'inquiry.sla_breached', …})`。
  - 用 `ctx.waitUntil(tick())` 包整个流水线，避免 scheduled 返回后
    runtime 把入队的 send 砍掉。
  - 错误策略明确：单条 send 失败用 `allSettled` 吞掉日志（队列本身
    at-least-once，且 newlyBreached 防重复，漏一条比刷屏成本低）；
    `recomputeSlaBatch` 抛错任由它冒出，整次 invocation 由 Cloudflare
    标记失败，下一 tick 重跑。
  - 扩展 `Env`：新增 `DB: D1Database` 和 `NOTIFY_QUEUE: Queue<NotifyPayload>`
    两个 binding 类型，与新 toml 里的声明一一对应。
- **`src/lib/inquiry-sla.test.ts`** — 5 个新测试 + fake D1 扩展（49 → 54）：
  - 空 id 列表 → 不查询、返回空数组；
  - 多 id 正常映射 + overdueMinutes 计算（30min / 55min）；
  - NULL customer_email / customer_name 折叠成空串；
  - 状态在 fetch 时已退出 SLA 阶段 → 该 id 被丢弃；
  - NULL `sla_due_at` 与 "due 在未来" 双路径都 clamp 到 0min。
- fake D1 加了第三条 `.all()` 路径：`WHERE id IN (...)` 用 `args` 做 id
  集合过滤，从 `opts.inquiries` 里筛匹配行。新计数器 `reads.byIds`
  让测试能断言"零 ids 时不查询"。`FakeInquiryRow` 新增可选 `customer_email`
  / `customer_name` 字段，既有 6 个 newlyBreached 测试零回归。

#### Verified
- `npx vitest run src/lib/inquiry-sla.test.ts` → **54 / 54 passed**, 21 ms.
- `npx vitest run` (全套) → **84 / 84 passed**, 771 ms.
- `npx tsc --noEmit | grep -E "inquiry-sla|workers/consumer"` → **empty**。
- `npx tsc --noEmit | grep -c "error TS"` → **65**（与上一批基线一致，
  零新增）。

#### Scope discipline
- 5 个文件：wrangler.toml + index.ts + inquiry-sla.ts + inquiry-sla.test.ts +
  CHANGELOG。超出 ≤ 3 软上限 2 个，理由与上一批
  `markStatusTransitioned` 相同：cron 触发器声明（toml）与处理器实现
  （index.ts）必须同批，半边落地无法验证；新业务函数
  （fetchSlaBreachedSnapshots）与其测试也必须同批。
- 零新增依赖。没有引入 miniflare —— scheduled() 是 4 行 thin glue，
  所有非琐碎逻辑都在 inquiry-sla.ts 中并用 fake D1 单测覆盖。一次真正的
  miniflare 集成测试值得做，但作为独立批次（连同跨 worker 共享代码的
  v4.0 阶段 1 迁移）。

#### Now actually live
- **M5 SLA 通知链路第一次通电**：cron tick 每 5 分钟扫表 → 把刚翻红的
  询盘按 thick payload 形状入队 → 同一 worker 的 notify-queue consumer
  渲染 → fanout 到配置好的 Slack / Discord / WeCom。
- 对照 SPEC §0.1 的 5 条目标，本批次完成第 5 条"每日巡检"的 5-min 频
  道（dailySlaDigest 独立批次再做）。

#### Not in scope (carry-over)
- 跨 worker import 路径 `../../../src/lib/inquiry-sla` —— 现阶段直接相
  对路径可行（wrangler/esbuild 打包到一起），但 v4.0 重构进入阶段 1
  时会把 SLA 模块迁到 `src/features/inquiry/sla.ts`，届时 consumer 的
  import 跟着改 path alias 即可。
- miniflare 集成测试 —— 覆盖批 SELECT 的实际 SQL + scheduled() 触发链。
- POST /:id/messages / POST /:id/notes 也要写 `responded_at`（SPEC §1.4
  剩余两条 trigger）。
- 管理员 GET 列表返回 SLA 字段（目前只有 PATCH 返回）。
- `POST /api/admin/inquiries/sla/recompute` 手动端点（SPEC §3.2）。
- 每日 09:00 `dailySlaDigest` cron（SPEC §6.3）。

---

### 2026-05-16 · `inquiry.sla_breached` 通知形状 + 渲染（小批次闭环）

#### Added
- **`workers/consumer/src/notification.ts`**:
  - New `InquirySlaBreachedPayload` discriminated-union member on
    `NotifyPayload`. Fields: `inquiryId`, `customerEmail`, `customerName`,
    `status` (`'new'|'processing'|'quoted'`), `overdueMinutes`.
  - Decision: **thick payload** — the producer (future cron entry) packs
    customer info + overdue duration when enqueueing, so the consumer
    never needs a D1 binding to render. Aligns with how `inquiry.created`
    already carries customer fields.
  - New exported pure function `formatSlaBreached(p)` producing
    `{ title, text }`:
    - Title: `🔴 SLA Breach #42 (new)` — id + current stage at a glance.
    - Text: `Overdue by 1h 15min — Name <email>`.
  - New private helper `formatDuration(minutes)` rendering compact
    `Nmin` / `Nh` / `Nh Mmin`, clamps negatives to 0min defensively.
  - `EventPayload = InquiryCreatedPayload | InquirySlaBreachedPayload`
    extracted as an internal alias so `fanoutEvent` + `renderEvent` accept
    the whole event family.
  - `handleNotifyBatch` switch now uses fallthrough
    (`case 'inquiry.created': case 'inquiry.sla_breached':`) — both
    routes go through the same fanout path, keeping channel rendering
    consistent.
- **`workers/consumer/src/notification.test.ts`** — 7 new cases
  (4 → 11 total):
  - title contains id + stage;
  - text contains overdue duration + customer;
  - sub-hour rendering (`5min` / `59min`);
  - whole-hour rendering (`1h` / `3h`, no trailing `0min`);
  - mixed `1h 15min` / `2h 5min`;
  - distinct stages in title (`processing` / `quoted`);
  - zero/negative `overdueMinutes` clamps to `0min` (defensive).

#### Fixed (mid-batch self-correction)
- **`workers/consumer/src/notification.ts:175`** — the `default:`
  exhaustiveness guard `const exhaustive: never = p.event` broke once the
  union grew past one event (TS narrows `p` to `never` after all cases,
  so `p.event` is "property does not exist on never"). Switched to the
  standard `const _exhaustive: never = p;` form. Confirmed by tsc going
  from 2 new errors back to baseline.

#### Verified
- `npx vitest run workers/consumer/src/notification.test.ts` → **11 / 11
  passed**, 6 ms.
- `npx vitest run` (full) → **79 / 79 passed**, 725 ms.
- `npx tsc --noEmit | grep workers/consumer/src/notification` → **empty**.
- `npx tsc --noEmit | grep -c "error TS"` → **65** (unchanged baseline).

#### Scope discipline
- 3 files: notification.ts (business) + notification.test.ts (test) +
  CHANGELOG. Exactly at the ≤ 3 cap.
- Zero new dependencies.
- Original "cron entry + miniflare integration test" target deliberately
  split: this batch only stabilises the message shape and renderer; the
  follow-up batch wires the scheduled handler and the wrangler binding.

#### Not in scope (carry-over)
- `workers/consumer/wrangler.toml`: D1 binding + `[triggers] crons`.
- `workers/consumer/src/index.ts`: `scheduled()` handler invoking
  `recomputeSlaBatch` and enqueueing `inquiry.sla_breached` for each
  `newlyBreached` id.
- miniflare integration test for the batch SQL.

---

### 2026-05-16 · `recomputeSlaBatch` 纯函数（小批次闭环）

#### Added
- **`src/lib/inquiry-sla.ts`** — new D1-aware batch function
  `recomputeSlaBatch(db, opts?)`:
  - One `SELECT` across `status IN ('new','processing','quoted')` rows.
  - Per-row pure computation (`computeSlaDueAt` + `computeSlaStatus`) — no
    extra reads, no N+1.
  - Issues `UPDATE inquiries SET sla_status, sla_due_at WHERE id = ?` only
    when the cached pair has actually changed.
  - Returns `{ scanned, updated, newlyBreached }`. `newlyBreached` lists
    inquiry ids that flipped INTO red (rows already at red are excluded
    so each breach fires at most once per state change).
  - **Deliberately does not enqueue notifications** — the cron entry
    point (next batch) will push `newlyBreached` onto `NOTIFY_QUEUE`. This
    keeps the function pure-D1 and testable without queue mocks.
- Exports new interface `RecomputeSlaBatchResult`.
- **`src/lib/inquiry-sla.test.ts`** — 7 new cases (42 → 49 total):
  - empty result set → zeros;
  - aligned row → no UPDATE;
  - stale-NULL cache → UPDATE with computed values;
  - newly breached (yellow→red) → recorded in `newlyBreached`;
  - already-red stays red → NOT recorded in `newlyBreached` (no notification spam);
  - mixed batch of 3 rows (aligned + stale + newly breached) → correct counts;
  - `opts.config` injection bypasses `readSlaConfig`.
- Extended fake D1: added `.all<T>()` returning `opts.inquiries`, regex
  match for the multi-line batch SQL, new `reads.batch` counter, refactored
  prepared-statement builder so `.all()` / `.first()` / `.run()` are
  callable directly on `prepare()` or after `bind()` (matches real
  D1PreparedStatement surface).

#### Verified
- `npx vitest run src/lib/inquiry-sla.test.ts` → **49 / 49 passed**, 20 ms.
- `npx vitest run` (full) → **72 / 72 passed**, 778 ms.
- `npx tsc --noEmit | grep inquiry-sla` → **empty**.
- `npx tsc --noEmit | grep -c "error TS"` → **65** (unchanged, no new errors).

#### Verification failure recovered
- First run: 5 of 7 new batch tests failed because the fake D1's `.all()`
  used `sql.includes('FROM inquiries WHERE status IN')` against a
  multi-line template-string SQL with embedded newlines + indent. Switched
  the path predicate to a regex pair (`/FROM\s+inquiries/i` + `/status\s+IN\s*\(/i`).
  Business logic was unaffected — the inline note in CHANGELOG keeps the
  test-infra constraint visible for future batches.

#### Scope discipline
- 3 files: inquiry-sla.ts (business append) + inquiry-sla.test.ts (test
  + fake-D1 expansion) + CHANGELOG. Exactly at the ≤ 3 cap.
- Zero new dependencies (no miniflare, no better-sqlite3 yet — fake D1
  is sufficient for contract verification).

#### Not in scope (carry-over)
- Hooking `recomputeSlaBatch` into a real cron trigger needs:
  (a) D1 binding in `workers/consumer/wrangler.toml`,
  (b) a `scheduled()` handler in `workers/consumer/src/index.ts`,
  (c) `[triggers] crons` declaration.
  That's a 3-file cross-module change — single follow-up batch.
- `inquiry.sla_breached` enqueueing — same follow-up batch (notification
  union already has the case wired in via the M5 prerequisite work).
- `dailySlaDigest` (SPEC §6.3) — separate batch.

---

### 2026-05-16 · `markStatusTransitioned` + PATCH /status 挂接（小批次闭环）

#### Added
- **`src/lib/inquiry-sla.ts`** — new D1-aware function `markStatusTransitioned(db, inquiryId, newStatus, opts?)`:
  - Single UPDATE writes `status` + `last_activity_at = now` +
    `responded_at = COALESCE(responded_at, ?)`.
  - The `responded_at` placeholder is `NULL` when `newStatus === 'spam'`,
    so COALESCE keeps existing value (or stays NULL) — spam classification
    never counts as a sales response (SPEC §1.4).
  - On `meta.changes === 0` (row not found): returns `{ found: false, sla: null }`
    without invoking `recomputeSla`.
  - On success: chains into `recomputeSla(db, inquiryId, { now })` so the
    cached SLA columns reflect the new stage immediately.
- Exports new interface `MarkStatusTransitionedResult`.
- **`src/lib/inquiry-sla.test.ts`** — 5 new cases (37 → 42 total):
  - first non-spam transition writes ISO timestamps for both columns;
  - spam transition passes NULL for `responded_at`;
  - row not found short-circuits — no SLA SELECT, no chained UPDATE;
  - successful transition chains into a second UPDATE on `sla_status`;
  - `opts.now` omission produces valid ISO 8601 (Z-suffixed) timestamps.
- Extended the fake D1: added `writes: Array<{sql,args}>` generic write log
  and `opts.notFound` to force `meta.changes = 0`. Existing `updates`
  shorthand kept for backward compat with the recomputeSla suite.

#### Changed
- **`src/lib/inquiry-routes.ts:427-451`** — `PATCH /:id/status` now calls
  `markStatusTransitioned` instead of issuing its own naked `UPDATE
  inquiries SET status = ?`. The response payload now includes
  `sla: RecomputeSlaResult` so admin UIs can render the freshly-computed
  badge without a follow-up GET. Audit + 404 semantics unchanged.

#### Verified
- `npx vitest run src/lib/inquiry-sla.test.ts` → **42 / 42 passed**, 14 ms.
- `npx vitest run` (full) → **65 / 65 passed**, 714 ms.
- `npx tsc --noEmit | grep -E "inquiry-sla|inquiry-routes"` → **empty**.
- `npx tsc --noEmit | grep -c "error TS"` → **65** (unchanged from baseline,
  zero new errors).

#### Scope discipline
- 4 files: inquiry-sla.ts (business append) + inquiry-routes.ts (single
  route swap) + inquiry-sla.test.ts (fake D1 + 5 new tests) + CHANGELOG.
  One over the soft cap of 3, justified because the route and its callee
  must land together — half a change leaves the route still using the
  legacy bare UPDATE and provides no SLA refresh.

#### Now actually live
- SLA cache **starts flowing**: every PATCH /:id/status now updates both
  the parent row (status / last_activity_at / responded_at) and the SLA
  cache (sla_status / sla_due_at). Manual curl against the admin endpoint
  is the first end-to-end-runnable verification of the M5 SLA path.

#### Not in scope (carry-over)
- Wiring into `POST /:id/messages` and `POST /:id/notes` (SPEC §1.4 also
  requires `responded_at` first-set there) — separate batch; could be a
  one-liner using the same `markStatusTransitioned`-style helper or a
  dedicated `touchActivity(db, id)`.
- 5-min batch cron handler.
- Admin GET list now returns SLA fields (currently only PATCH returns them).

---

### 2026-05-16 · `recomputeSla` + `readSlaConfig`（小批次闭环）

#### Added
- **`src/lib/inquiry-sla.ts`** — first D1-aware helpers in this module:
  - `readSlaConfig(db)` — reads `inquiry.sla_config` from `site_settings`,
    defensively validates the JSON shape (three stages, each with numeric
    `hours` + `yellow_pct`), and falls back to `DEFAULT_SLA_CONFIG` on any
    failure (missing row, NULL value, malformed JSON, partial stages,
    wrong field types).
  - `recomputeSla(db, inquiryId, opts?)` — reads one inquiry row, computes
    `sla_due_at` / `sla_status` via the existing pure functions, and writes
    them back **only if either value changed** (idempotent — the 5-min cron
    can re-run cheaply). `opts.now` and `opts.config` are injection points
    for tests and for the future batch cron path. NULL `last_activity_at`
    is anchored on `now` so legacy rows aren't penalised.
  - New exported types: `RecomputeSlaResult`.
- **`src/lib/inquiry-sla.test.ts`** — 13 new cases (24 → 37 total):
  - `readSlaConfig` × 6: happy path, row absent, NULL value, malformed JSON,
    missing stage, wrong stage shape.
  - `recomputeSla` × 7: row missing, fresh-new green path, closed clearing
    a stale cache, idempotent no-write, red after overdue, NULL anchor
    fallback to `now`, config read from D1 when not injected.
  - Tests use a minimal D1Database fake (vitest only — no native sqlite
    dependency) that records `UPDATE` invocations and counts `SELECT`s.

#### Verified
- `npx vitest run src/lib/inquiry-sla.test.ts` → **37 / 37 passed**, 25 ms.
- `npx vitest run` (full) → **60 / 60 passed**, 712 ms.
- `npx tsc --noEmit | grep inquiry-sla` → **empty**.
- `npx tsc --noEmit | grep -c "error TS"` → **65** (unchanged from baseline,
  no new errors introduced).

#### Scope discipline
- 3 files: inquiry-sla.ts (business append) + inquiry-sla.test.ts (test
  append) + CHANGELOG. Exactly at the ≤ 3 cap.
- Zero new dependencies. Decision: fake D1Database in-test instead of
  pulling in `better-sqlite3` — keeps the batch self-contained and avoids
  a Windows-native build step. SQL syntax is therefore not verified end-
  to-end; the future cron handler batch is a good place to add one
  integration test with miniflare to cover that gap.

#### Not in scope (carry-over)
- The 5-minute batch cron handler (SPEC §6.2 `recomputeSlaBatch`) — needs
  Worker entry wiring + `wrangler.toml` cron trigger; separate batch.
- Hooking `recomputeSla` into the `PATCH /status` / `POST /messages` /
  `POST /notes` admin routes (SPEC §3.1) — touches `inquiry-routes.ts`,
  separate batch.
- The manual `POST /api/admin/inquiries/sla/recompute` endpoint (SPEC §3.2).

---

### 2026-05-16 · Consumer payload type exports（小批次闭环）

#### Fixed
- **`workers/consumer/src/notification.ts:33`** — `type NotifyPayload` is now
  exported.
- **`workers/consumer/src/email.ts:41`** — `type EmailPayload` is now
  exported.
- **`workers/consumer/src/index.ts:1-2`** — imports now bring the two payload
  types into scope so `as MessageBatch<EmailPayload>` / `as
  MessageBatch<NotifyPayload>` resolve. The two `TS2304 Cannot find name`
  errors carried by `index.ts(18,21)` since the consumer was written are
  finally cleared.

#### Verified
- `npx tsc --noEmit | grep "workers/consumer/src"` → **empty**.
- `npx tsc --noEmit | grep -c "error TS"` → **65** (was 67 in the previous
  batch baseline; -2 matches the two `index.ts` errors that just disappeared).
- `npx vitest run` → **47 / 47 passed**, no regression.

#### Scope discipline
- 4 files: notification.ts + email.ts + index.ts (each 1-line change) +
  CHANGELOG. One over the soft cap of 3, justified because the export +
  import must land in the same batch — any one of them missing keeps tsc
  red.
- Pure type-layer change: not a single bit of runtime behaviour changed.
  `wrangler build` had been silently tolerating these dangling names by
  treating `as` casts as runtime no-ops; tsc was strict about them.

---

### 2026-05-16 · NotifyPayload 业务事件 fanout（小批次闭环）

#### Fixed
- **`workers/consumer/src/notification.ts`** — `NotifyPayload` is now a
  discriminated union of `ChannelNotifyPayload` (legacy `{channel,text,title}`)
  and `InquiryCreatedPayload` (`{event:'inquiry.created',inquiryId,...}`).
  The previous shape silently dropped every `inquiry.created` message
  enqueued by `src/lib/inquiry-routes.ts:215` because no `switch` case
  matched. `handleNotifyBatch` now branches on the `'event' in p`
  discriminant and, for inquiry events, fans out to every webhook URL
  configured in env (`SLACK_WEBHOOK` / `DISCORD_WEBHOOK` / `WECOM_WEBHOOK`)
  via `Promise.allSettled`. At-least-once delivery: ack when any channel
  succeeded, retry only when all configured channels failed; if zero
  channels are configured the message is acked (no retry storm). The
  channel-form path is unchanged.

#### Added
- **`workers/consumer/src/notification.test.ts`** — 4 unit tests for the
  newly exported pure helper `formatInquiryCreated(payload)`:
  - title contains the inquiry id;
  - text contains the customer name + email;
  - numeric ids (small + large) render correctly (regression guard for the
    M5 prerequisite that flipped `inquiries.id` from UUID-string to
    AUTOINCREMENT-integer);
  - special characters in name/email are passed through verbatim (per-channel
    payload helpers handle escaping).

#### Changed
- **`vitest.config.ts`** — `include` extended from `['src/**/*.test.ts']` to
  also cover `'workers/**/src/**/*.test.ts'` so the consumer's tests run
  alongside the root suite.

#### Verified
- `npx vitest run` → **47 / 47 passed** (43 existing + 4 new), duration ≈ 730 ms.
- `npx tsc --noEmit | grep "workers/consumer/src/notification"` → empty.
- Total tsc error count = **67** (unchanged from the previous batch baseline);
  the 2 `index.ts(18,21)` errors visible in this batch's filter are
  pre-existing — `EmailPayload` / `NotifyPayload` were never exported, so
  `MessageBatch<…>` in `index.ts` has always failed name resolution. Not in
  this batch's scope.

#### Scope discipline
- 4 files: notification.ts (business) + notification.test.ts (test) +
  vitest.config.ts (test infrastructure) + CHANGELOG. One over the soft
  cap of 3, with the test infrastructure file justified as "required for
  the unit test to be discovered" — no business-logic cross-module change.

#### Known-bug carry-over (not addressed in this batch)
- `workers/consumer/src/{index.ts, email.ts, notification.ts}` — type
  exports missing for `EmailPayload` and `NotifyPayload`. Single-line fix
  (`export` keyword) per file, but spans 3 files → separate batch.

---

### 2026-05-16 · `AuditAction` union 补全（小批次闭环）

#### Fixed
- **`src/lib/audit.ts`** — added three missing literals to the `AuditAction`
  union and the parallel `AUDIT_ACTIONS` constant dictionary:
  `inquiry.note` / `inquiry.message` / `inquiry.quote`. These were already
  emitted by `src/lib/inquiry-routes.ts:503/577/649` as plain string literals
  but rejected by the type-checker, producing 3 pre-existing `tsc` errors.

#### Verified
- `npx tsc --noEmit | grep -E "AuditAction|inquiry\.(note|message|quote)"`
  → **empty** (baseline = 3 errors).
- `npx tsc --noEmit | grep "src/lib/inquiry-routes.ts"`
  → **empty** (the file is now fully clean).
- `npx vitest run` → **43 / 43 passed**, no regression.

#### Scope discipline
- 1 file modified (`audit.ts`) + CHANGELOG update = 2 files total.
- No new runtime behaviour: the strings were already in use; this batch
  only legalises them at the type layer.

---

### 2026-05-16 · M5 切片 A · 基石模块（小批次闭环）

#### Added
- **`src/lib/inquiry-sla.ts`** — pure SLA primitives consumed by the future
  cron / API / UI layers:
  - `computeSlaDueAt(status, baseAt, config)` — deadline arithmetic;
    returns `null` for `closed` / `spam`.
  - `computeSlaStatus(slaDueAt, now, stage)` — three-tier classification
    (green / yellow / red); `now` is injected for deterministic testing.
  - `isSlaStage(status)` type guard.
  - `DEFAULT_SLA_CONFIG` fallback that mirrors `scripts/seed/dev-sla.sql`.
- **`src/lib/inquiry-sla.test.ts`** — 24 unit tests covering: stage guard
  (5), `computeSlaDueAt` for every status + custom hours + immutability (7),
  `computeSlaStatus` boundary cases including deadline-at-zero / yellow_pct
  extremes / scaling with stage.hours (11), and a sentinel test that breaks
  if `DEFAULT_SLA_CONFIG` drifts from `scripts/seed/dev-sla.sql` (1).

#### Verified
- `npx vitest run` → **43 / 43 passed** (19 pre-existing + 24 new),
  duration ≈ 700 ms.
- `npx tsc --noEmit` → zero diagnostics in `src/lib/inquiry-sla*.ts`.

#### Scope discipline
- 3 new files, 0 modifications to existing modules.
- No D1 / KV / Hono / Cloudflare runtime dependencies — the module is
  testable in pure Node.

---

### Earlier work in this session (context, not part of the current batch)

These changes were landed in prior small batches and are documented here for
continuity:

- **v4.0 stage 0 — scaffolding**: tsconfig path aliases (`@core/*`,
  `@features/*`, `@ui/*`); `src/core/{errors,http,logger}.ts` + README;
  Vitest 3.2.4 + `npm run test:unit{,:watch}`; example tests for
  `markdown.ts` and `core/errors.ts`.
- **workers cleanup**: archived empty `workers/consumers/` and
  `workers/notify-consumer/` (renamed with `.archived` suffix); added
  `workers/README.md` marking `workers/consumer/` as canonical.
- **M5 prerequisite — `inquiries.id` type fix**: `src/lib/inquiry-routes.ts`
  public POST now uses D1 `meta.last_row_id` instead of generating a UUID
  into the INTEGER PK column, restoring valid FK linkage between
  `inquiries.id` and `inquiry_items.inquiry_id` and fixing the empty
  reference-number bug in the success screen.
- **M5 prerequisite — consumer type alignment**: `workers/consumer/src/email.ts`
  `InquiryConfirmPayload.inquiryId` typed as `number` to match
  `QuoteReadyPayload`.
- **M5 prerequisite — migration + seed**: `migrations/0009_inquiry_sla.sql`
  (new columns `assigned_to`, `responded_at`, `last_activity_at`,
  `sla_status`, `sla_due_at`; new table `inquiry_assignments`; 3 indexes;
  legacy-row `last_activity_at` backfill); `scripts/seed/dev-sla.sql`
  (default thresholds + empty routing rules).

### Known issues carried forward

- `workers/consumer/src/notification.ts` `NotifyPayload` shape
  (`{channel, text, title}`) does **not** match what `inquiry-routes.ts`
  pushes to `NOTIFY_QUEUE` (`{event, inquiryId, ...}`). To be fixed in M5
  main body or as a separate small batch.
- `src/lib/audit.ts` `AuditAction` union lacks `inquiry.note`,
  `inquiry.message`, `inquiry.quote` literals — three pre-existing tsc
  errors in `inquiry-routes.ts` (lines 503 / 577 / 649). Not in M5
  prerequisite scope.
- `migrations/consolidated.sql` is not re-entrant (contains `ALTER TABLE`
  without `IF NOT EXISTS`, which SQLite does not support anyway), so
  re-running it on an initialised D1 fails with `duplicate column name`.
  Tracked in v4.0 plan §4.
