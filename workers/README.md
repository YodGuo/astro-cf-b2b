# workers/

Cloudflare Queue consumer workers. Each subdirectory is a separately deployed
Worker with its own `wrangler.toml`.

## Canonical worker

**`consumer/`** is the only active consumer. It handles both `email-queue`
and `notify-queue` from a single Worker (see `consumer/wrangler.toml` for the
binding declarations). Deploy with `npm run deploy:consumer` from the repo
root.

## Archived

`consumers.archived/` and `notify-consumer.archived/` are leftovers from
earlier iterations that have since been folded into `consumer/`. Kept on disk
under the `.archived` suffix instead of deleted so the migration can be
reversed if anything turns out to be missing. Safe to delete once v4.0 stage 0
has been live for one release cycle.

## Adding a new queue

Prefer adding a new `[[queues.consumers]]` block to `consumer/wrangler.toml`
and routing inside `consumer/src/index.ts` over creating another worker
directory — one consumer worker, multiple queues is the established pattern.
