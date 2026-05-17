import { useEffect, useState } from 'preact/hooks';
import TurnstileWidget from './TurnstileWidget';

/**
 * News-post comment section. Mounted as a Preact island under the article
 * body so the surrounding page stays SSG. Submits go to /api/comments and
 * land in `pending` state — admin must approve before they show up here.
 *
 * UX priorities:
 *   1. Approved comments load and render fast (single fetch, cached locally
 *      across re-mounts via the `cache` ref isn't necessary for v1).
 *   2. After submit we show "thanks, awaiting review" rather than dumping the
 *      pending entry into the list, which would be misleading.
 *   3. Honeypot input is offscreen with aria-hidden so screen readers and
 *      autofill skip it.
 */

interface Props {
  postSlug: string;
  turnstileSiteKey?: string;
}

interface Entry {
  id: number;
  authorName: string;
  content: string;
  createdAt: string;
}

interface SubmitResponse {
  ok?: boolean;
  id?: number;
  error?: string;
  issues?: { path: (string | number)[]; message: string }[];
}

export default function CommentSection({ postSlug, turnstileSiteKey }: Props) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [content, setContent] = useState('');
  const [hp, setHp] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoadError(null);
    fetch(`/api/comments?post_slug=${encodeURIComponent(postSlug)}`, {
      credentials: 'same-origin',
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { entries: Entry[] };
        if (alive) setEntries(data.entries);
      })
      .catch((e) => {
        if (alive) setLoadError(String(e instanceof Error ? e.message : e));
      });
    return () => {
      alive = false;
    };
  }, [postSlug]);

  async function onSubmit(e: Event) {
    e.preventDefault();
    setSubmitError(null);
    if (content.trim().length < 2) {
      setSubmitError('Please write a longer comment.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/comments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postSlug,
          authorEmail: email,
          content,
          hp,
          turnstileToken: turnstileToken || undefined,
        }),
      });
      if (res.status === 422) {
        const j = (await res.json()) as SubmitResponse;
        setSubmitError(j.issues?.[0]?.message ?? 'Some fields need attention.');
        return;
      }
      if (res.status === 429) {
        setSubmitError('Too many submissions from your network. Please wait a bit and try again.');
        return;
      }
      if (res.status === 404) {
        setSubmitError('This post is not accepting comments.');
        return;
      }
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as SubmitResponse;
        setSubmitError(j.error ?? `Submission failed (${res.status})`);
        return;
      }
      setDone(true);
      setContent('');
    } catch (err) {
      setSubmitError(String(err instanceof Error ? err.message : err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section class="mt-12 pt-10 border-t border-gray-100">
      <h2 class="text-lg font-semibold text-gray-800 mb-5">
        Comments {entries && <span class="text-gray-400 text-sm font-normal">({entries.length})</span>}
      </h2>

      {/* List */}
      <div class="space-y-4 mb-10">
        {loadError && (
          <p class="text-xs text-red-500">Couldn't load comments: {loadError}</p>
        )}
        {!loadError && entries === null && (
          <p class="text-xs text-gray-400">Loading comments…</p>
        )}
        {!loadError && entries?.length === 0 && (
          <p class="text-xs text-gray-400">No comments yet — be the first to share your thoughts.</p>
        )}
        {entries?.map((e) => (
          <article key={e.id} class="bg-white border border-gray-100 rounded-lg p-4">
            <div class="flex items-center justify-between mb-2">
              <span class="text-sm font-medium text-gray-700">{e.authorName}</span>
              <span class="text-[11px] text-gray-400">{shortTime(e.createdAt)}</span>
            </div>
            <p class="text-sm text-gray-700 whitespace-pre-wrap">{e.content}</p>
          </article>
        ))}
      </div>

      {/* Form */}
      {done ? (
        <div class="bg-green-50 border border-green-100 rounded-lg p-4 text-sm text-green-800">
          ✓ Thanks — your comment is awaiting review and will appear once approved.
        </div>
      ) : (
        <form onSubmit={onSubmit} class="bg-white border border-gray-100 rounded-lg p-5 space-y-3">
          <h3 class="text-sm font-semibold text-gray-700">Leave a comment</h3>
          {submitError && (
            <div class="bg-red-50 border border-red-100 text-red-600 text-xs rounded p-2">{submitError}</div>
          )}
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label class="block">
              <span class="text-xs text-gray-500 mb-1 block">Name (optional)</span>
              <input
                type="text"
                value={name}
                onInput={(e) => setName((e.target as HTMLInputElement).value)}
                class="cmt-input"
                maxLength={120}
              />
            </label>
            <label class="block">
              <span class="text-xs text-gray-500 mb-1 block">Email *</span>
              <input
                type="email"
                required
                value={email}
                onInput={(e) => setEmail((e.target as HTMLInputElement).value)}
                class="cmt-input"
                maxLength={200}
              />
            </label>
          </div>
          <label class="block">
            <span class="text-xs text-gray-500 mb-1 block">Comment *</span>
            <textarea
              required
              rows={4}
              value={content}
              onInput={(e) => setContent((e.target as HTMLTextAreaElement).value)}
              class="cmt-input"
              maxLength={2000}
              placeholder="Share your thoughts…"
            />
          </label>

          {/* Honeypot — offscreen, ignored by humans / readers / autofill. */}
          <div aria-hidden="true" style="position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden">
            <label>
              Don't fill this in:
              <input
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={hp}
                onInput={(e) => setHp((e.target as HTMLInputElement).value)}
              />
            </label>
          </div>

          {turnstileSiteKey && (
            <TurnstileWidget
              siteKey={turnstileSiteKey}
              onToken={setTurnstileToken}
              onExpire={() => setTurnstileToken('')}
            />
          )}

          <div class="flex items-center justify-between gap-3 pt-1">
            <p class="text-[11px] text-gray-400">
              Your email is not displayed publicly. Comments are moderated before publishing.
            </p>
            <button
              type="submit"
              disabled={submitting || (!!turnstileSiteKey && !turnstileToken)}
              class="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-md text-sm font-medium disabled:opacity-50"
            >{submitting ? 'Posting…' : 'Post Comment'}</button>
          </div>

          <style>{`
            .cmt-input {
              width: 100%;
              border: 1px solid #e5e7eb;
              border-radius: 0.375rem;
              padding: 0.5rem 0.75rem;
              font-size: 0.875rem;
            }
            .cmt-input:focus {
              outline: none;
              border-color: #2563eb;
            }
          `}</style>
        </form>
      )}
    </section>
  );
}

function shortTime(iso: string): string {
  if (!iso) return '';
  return iso.slice(0, 16).replace('T', ' ');
}
