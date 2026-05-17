# src/core/

Shared kernel — cross-cutting infrastructure that every feature can depend on,
but which has no business semantics of its own.

## Layout (target, v4.0)

```
core/
├── errors.ts          # AppError hierarchy
├── http.ts            # Hono factory + standard envelopes
├── logger.ts          # Structured JSON-line logger
├── db/                # D1 client + query helpers (Phase 1)
├── auth/              # Better Auth factory + Policy matrix (Phase 5)
├── cache/             # KV abstraction (Phase 4)
├── queue/             # Typed EMAIL_QUEUE / NOTIFY_QUEUE producers (Phase 3)
├── storage/           # R2 helpers (Phase 4)
├── events/            # In-process event bus (Phase 3)
├── config/            # Unified site-settings service (Phase 4)
├── validation/        # Shared Zod helpers + field descriptors (Phase 7)
├── audit/             # Audit writer + event subscribers (Phase 3)
└── types/             # Shared types (User, Role, Locale, ...)
```

## Current state (Phase 0)

Only `errors.ts`, `http.ts`, `logger.ts` are present. The rest are added in
later phases per `ARCHITECTURE_REFACTOR_PLAN.md`.

## Rules

1. Files in `core/` MUST NOT import from `features/` or `pages/`.
2. Files in `core/` MAY import from each other, but keep the dependency graph
   shallow — `errors` and `logger` should stay leaf modules.
3. No business logic — if you're tempted to add an inquiry-specific helper
   here, it belongs in `features/inquiry/` instead.
