import { useEffect, useMemo, useState } from 'preact/hooks';
import TurnstileWidget from './TurnstileWidget';
import { COUNTRIES } from '../../lib/countries';

interface ProductOption {
  slug: string;
  title: string;
}

interface Item {
  productSlug: string;
  productName: string;
  quantity: number;
}

interface Props {
  products: ProductOption[];
  turnstileSiteKey?: string;
  t?: Record<string, string>;
  defaultValues?: {
    name?: string;
    email?: string;
    company?: string;
    country?: string;
  };
}

interface SubmitResponse {
  ok?: boolean;
  id?: number;
  error?: string;
  issues?: { path: (string | number)[]; message: string }[];
}

/**
 * Public inquiry form. Pre-fills one item from ?product=<slug> in the URL
 * (typed without an SSR round-trip — we just read window.location). Customers
 * can add more line items, edit quantities, or remove rows.
 *
 * Validation is duplicated client-side for UX (highlight missing fields) and
 * server-side for security (zod in /api/inquiry).
 */
export default function InquiryForm({ products, turnstileSiteKey, t, defaultValues }: Props) {
  const tr = (key: string, fallback: string) => t?.[key] ?? fallback;

  const productMap = useMemo(() => {
    const m = new Map<string, ProductOption>();
    for (const p of products) m.set(p.slug, p);
    return m;
  }, [products]);

  const [name, setName] = useState(defaultValues?.name ?? '');
  const [email, setEmail] = useState(defaultValues?.email ?? '');
  const [company, setCompany] = useState(defaultValues?.company ?? '');
  const [country, setCountry] = useState(defaultValues?.country ?? '');
  const emailLocked = !!defaultValues?.email;
  const [message, setMessage] = useState('');
  const [hp, setHp] = useState(''); // honeypot
  const [hpPhone, setHpPhone] = useState(''); // honeypot 2
  const [hpWebsite, setHpWebsite] = useState(''); // honeypot 3
  const [turnstileToken, setTurnstileToken] = useState('');
  const [items, setItems] = useState<Item[]>([]);
  const [pickerSlug, setPickerSlug] = useState('');
  const [attachments, setAttachments] = useState<{ r2Key: string; filename: string; size: number; mime: string }[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [moq, setMoq] = useState('');
  const [targetPrice, setTargetPrice] = useState('');
  const [deliveryDeadline, setDeliveryDeadline] = useState('');
  const [destinationPort, setDestinationPort] = useState('');
  const [applicationIndustry, setApplicationIndustry] = useState('');
  const [oemRequired, setOemRequired] = useState(false);
  const [fobRequired, setFobRequired] = useState(false);
  const [cifRequired, setCifRequired] = useState(false);
  const [paymentTerms, setPaymentTerms] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issues, setIssues] = useState<{ path: (string | number)[]; message: string }[]>([]);
  const [done, setDone] = useState<{ id: number } | null>(null);

  // Pre-fill from ?product=<slug>.
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const slug = sp.get('product');
    if (slug && productMap.has(slug)) {
      const p = productMap.get(slug)!;
      setItems([{ productSlug: p.slug, productName: p.title, quantity: 1 }]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function addItem() {
    if (!pickerSlug) return;
    if (items.some((it) => it.productSlug === pickerSlug)) {
      setPickerSlug('');
      return;
    }
    const p = productMap.get(pickerSlug);
    if (!p) return;
    setItems((prev) => [...prev, { productSlug: p.slug, productName: p.title, quantity: 1 }]);
    setPickerSlug('');
  }

  function removeItem(slug: string) {
    setItems((prev) => prev.filter((it) => it.productSlug !== slug));
  }

  function setQuantity(slug: string, q: number) {
    setItems((prev) =>
      prev.map((it) => (it.productSlug === slug ? { ...it, quantity: Math.max(1, q | 0) } : it)),
    );
  }

  async function onFileChange(e: Event) {
    const input = e.target as HTMLInputElement;
    const files = input.files;
    if (!files || files.length === 0) return;

    setUploadError(null);
    setUploading(true);

    for (const file of Array.from(files)) {
      try {
        const res = await fetch('/api/inquiry/upload', {
          method: 'POST',
          headers: {
            'Content-Type': file.type,
            'X-Filename': file.name,
          },
          body: file,
        });
        if (!res.ok) {
          const j = await res.json().catch(() => ({})) as Record<string, unknown>;
          throw new Error(String(j.error) || `Upload failed (${res.status})`);
        }
        const data = await res.json() as { r2Key: string; filename: string; mime: string };
        setAttachments((prev) => [...prev, {
          r2Key: data.r2Key,
          filename: data.filename,
          size: file.size,
          mime: data.mime,
        }]);
      } catch (err) {
        setUploadError(String(err instanceof Error ? err.message : err));
      }
    }

    setUploading(false);
    input.value = '';
  }

  function removeAttachment(index: number) {
    setAttachments((prev) => prev.filter((_, i) => i !== index));
  }

  async function onSubmit(e: Event) {
    e.preventDefault();
    setError(null);
    setIssues([]);

    if (items.length === 0) {
      setError(tr('inquiry.noItems', 'Please add at least one product.'));
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/inquiry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: name,
          customerEmail: email,
          company: company || null,
          country: country || null,
          message,
          items,
          moq: moq || null,
          targetPrice: targetPrice || null,
          deliveryDeadline: deliveryDeadline || null,
          destinationPort: destinationPort || null,
          applicationIndustry: applicationIndustry || null,
          oemRequired: oemRequired || null,
          fobRequired: fobRequired || null,
          cifRequired: cifRequired || null,
          paymentTerms: paymentTerms || null,
          hp,
          hpPhone,
          hpWebsite,
          turnstileToken: turnstileToken || undefined,
          attachments: attachments.length > 0 ? attachments : undefined,
        }),
      });
      if (res.status === 422) {
        const j = (await res.json()) as SubmitResponse;
        setIssues(j.issues ?? []);
        setError(tr('inquiry.fieldsAttention', 'Some fields need attention.'));
        return;
      }
      if (res.status === 429) {
        setError(tr('inquiry.rateLimited', 'Too many submissions from your network. Please wait a bit and try again.'));
        return;
      }
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as SubmitResponse;
        setError(j.error || tr('inquiry.submissionFailed', 'Submission failed. Please try again.'));
        return;
      }
      const data = (await res.json()) as SubmitResponse;
      setDone({ id: data.id ?? 0 });
    } catch (err) {
      setError(String(err instanceof Error ? err.message : err));
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <div class="bg-green-50 border border-green-200 rounded-xl p-6 text-center">
        <div class="text-3xl mb-3">✓</div>
        <h2 class="text-lg font-semibold text-gray-800 mb-2">{tr('inquiry.successTitle', 'Thank you — your inquiry was submitted.')}</h2>
        <p class="text-sm text-gray-600 mb-4">
          {done.id > 0 && <>{tr('inquiry.successRef', 'Reference')}: <code class="bg-white px-2 py-0.5 rounded text-xs">#{done.id}</code>. </>}
          {tr('inquiry.successCopy', "We've sent a copy to")} <span class="font-medium">{email}</span> {tr('inquiry.successReply', 'and the sales team will reply within 8 business hours.')}
        </p>

        <div class="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4 text-left">
          <div class="bg-white rounded-lg p-4 border border-gray-100">
            <div class="text-lg mb-1">📋</div>
            <h3 class="text-sm font-semibold text-gray-800 mb-1">{tr('inquiry.trackTitle', 'Track your inquiry')}</h3>
            <p class="text-[12px] text-gray-500 mb-2">{tr('inquiry.trackDesc', 'Register an account to track status, reply, and receive quotes.')}</p>
            <a href="/account/register" class="text-[12px] text-blue-600 hover:text-blue-700 font-medium">{tr('inquiry.registerNow', 'Register now →')}</a>
          </div>
          <div class="bg-white rounded-lg p-4 border border-gray-100">
            <div class="text-lg mb-1">💬</div>
            <h3 class="text-sm font-semibold text-gray-800 mb-1">{tr('inquiry.whatsappTitle', 'Chat on WhatsApp')}</h3>
            <p class="text-[12px] text-gray-500 mb-2">{tr('inquiry.whatsappDesc', 'Get faster responses via WhatsApp.')}</p>
            <a href={`https://wa.me/${window.__WHATSAPP_NUMBER__ || ''}`} target="_blank" rel="noopener noreferrer" class="text-[12px] text-green-600 hover:text-green-700 font-medium">{tr('inquiry.openWhatsApp', 'Open WhatsApp →')}</a>
          </div>
          <div class="bg-white rounded-lg p-4 border border-gray-100">
            <div class="text-lg mb-1">📦</div>
            <h3 class="text-sm font-semibold text-gray-800 mb-1">{tr('inquiry.myAccountTitle', 'My Account')}</h3>
            <p class="text-[12px] text-gray-500 mb-2">{tr('inquiry.myAccountDesc', 'View your inquiry history and manage your account.')}</p>
            <a href="/account" class="text-[12px] text-blue-600 hover:text-blue-700 font-medium">{tr('inquiry.goToAccount', 'Go to account →')}</a>
          </div>
        </div>

        <a href="/products" class="inline-block bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-md text-sm">
          {tr('inquiry.continueBrowsing', 'Continue browsing')}
        </a>
      </div>
    );
  }

  const remaining = products.filter((p) => !items.some((it) => it.productSlug === p.slug));
  const issueByPath = new Map<string, string>();
  for (const i of issues) issueByPath.set(i.path.join('.'), i.message);

  return (
    <form onSubmit={onSubmit} class="space-y-6 bg-white border border-gray-100 rounded-xl shadow-sm p-6">
      {error && (
        <div class="bg-red-50 border border-red-100 text-red-600 text-sm rounded-lg p-3">{error}</div>
      )}

      <fieldset>
        <legend class="text-sm font-semibold text-gray-700 mb-3">{tr('inquiry.yourContact', 'Your contact')}</legend>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label={`${tr('inquiry.name', 'Name')} *`} issue={issueByPath.get('customerName')}>
            <input
              required
              type="text"
              value={name}
              onInput={(e) => setName((e.target as HTMLInputElement).value)}
              class="input"
            />
          </Field>
          <Field label={`${tr('inquiry.email', 'Email')} *`} issue={issueByPath.get('customerEmail')}>
            <input
              required
              type="email"
              value={email}
              disabled={emailLocked}
              onInput={(e) => setEmail((e.target as HTMLInputElement).value)}
              class={`input${emailLocked ? ' bg-gray-100 text-gray-500 cursor-not-allowed' : ''}`}
            />
          </Field>
          <Field label={tr('inquiry.company', 'Company')}>
            <input
              type="text"
              value={company}
              onInput={(e) => setCompany((e.target as HTMLInputElement).value)}
              class="input"
            />
          </Field>
          <Field label={tr('inquiry.country', 'Country')}>
            <select
              value={country}
              onChange={(e) => setCountry((e.target as HTMLSelectElement).value)}
              class="input"
            >
              <option value="">{tr('inquiry.selectCountry', '— Select country —')}</option>
              {COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>{c.flag} {c.name}</option>
              ))}
            </select>
          </Field>
        </div>

        {/* Honeypot 2 — hidden phone field inside contact fieldset */}
        <div aria-hidden="true" style="position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden">
          <label>
            Phone (optional):
            <input
              type="text"
              name="phone_optional"
              tabIndex={-1}
              autoComplete="off"
              value={hpPhone}
              onInput={(e) => setHpPhone((e.target as HTMLInputElement).value)}
            />
          </label>
        </div>
      </fieldset>

      <fieldset>
        <legend class="text-sm font-semibold text-gray-700 mb-3">{tr('inquiry.productsInterest', 'Products of interest')}</legend>
        <div class="space-y-2">
          {items.length === 0 && (
            <p class="text-xs text-gray-400">{tr('inquiry.noProductsAdded', 'No products added yet. Pick one below or browse')} <a href="/products" class="text-blue-600 hover:underline">{tr('inquiry.ourCatalogue', 'our catalogue')}</a>.</p>
          )}
          {items.map((it) => (
            <div key={it.productSlug} class="flex items-center gap-3 bg-gray-50 rounded-md px-3 py-2">
              <div class="flex-1 min-w-0">
                <div class="text-sm font-medium text-gray-700 truncate">{it.productName}</div>
                <div class="text-[10px] text-gray-400 font-mono">{it.productSlug}</div>
              </div>
              <input
                type="number"
                min={1}
                max={99999}
                value={it.quantity}
                onInput={(e) => setQuantity(it.productSlug, Number((e.target as HTMLInputElement).value))}
                class="w-24 border border-gray-200 rounded-md px-2 py-1 text-sm text-right"
              />
              <button
                type="button"
                onClick={() => removeItem(it.productSlug)}
                class="text-gray-400 hover:text-red-500 text-sm"
                aria-label="Remove"
              >×</button>
            </div>
          ))}
        </div>
        {remaining.length > 0 && (
          <div class="flex gap-2 mt-3">
            <select
              value={pickerSlug}
              onChange={(e) => setPickerSlug((e.target as HTMLSelectElement).value)}
              class="flex-1 border border-gray-200 rounded-md px-3 py-2 text-sm"
            >
              <option value="">{tr('inquiry.addProduct', '— Add a product —')}</option>
              {remaining.map((p) => (
                <option key={p.slug} value={p.slug}>{p.title}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={addItem}
              disabled={!pickerSlug}
              class="px-4 py-2 text-sm border border-gray-200 rounded-md hover:border-gray-300 disabled:opacity-50"
            >{tr('inquiry.add', '+ Add')}</button>
          </div>
        )}
      </fieldset>

      <fieldset>
        <legend class="text-sm font-semibold text-gray-700 mb-3">{tr('inquiry.tellUsMore', 'Tell us more')}</legend>
        <Field label={`${tr('inquiry.messageLabel', 'Message (specs, MOQ, target price, lead time…)')} *`} issue={issueByPath.get('message')}>
          <textarea
            required
            rows={5}
            value={message}
            onInput={(e) => setMessage((e.target as HTMLTextAreaElement).value)}
            class="input"
          />
        </Field>

        {/* Honeypot 3 — hidden website field inside message fieldset */}
        <div aria-hidden="true" style="position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden">
          <label>
            Website:
            <input
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              value={hpWebsite}
              onInput={(e) => setHpWebsite((e.target as HTMLInputElement).value)}
            />
          </label>
        </div>
      </fieldset>

      <fieldset>
        <legend class="text-sm font-semibold text-gray-700 mb-3">{tr('inquiry.procurementDetails', 'Procurement Details (optional)')}</legend>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label={tr('inquiry.moq', 'MOQ Expectation')}>
            <input
              type="text"
              value={moq}
              onInput={(e) => setMoq((e.target as HTMLInputElement).value)}
              class="input"
              placeholder={tr('inquiry.moqPlaceholder', 'e.g. 500 pcs/month')}
            />
          </Field>
          <Field label={tr('inquiry.targetPrice', 'Target Unit Price')}>
            <input
              type="text"
              value={targetPrice}
              onInput={(e) => setTargetPrice((e.target as HTMLInputElement).value)}
              class="input"
              placeholder={tr('inquiry.targetPricePlaceholder', 'e.g. USD 5-8 / unit')}
            />
          </Field>
          <Field label={tr('inquiry.deliveryDeadline', 'Delivery Deadline')}>
            <input
              type="text"
              value={deliveryDeadline}
              onInput={(e) => setDeliveryDeadline((e.target as HTMLInputElement).value)}
              class="input"
              placeholder={tr('inquiry.deliveryDeadlinePlaceholder', 'e.g. Q3 2026')}
            />
          </Field>
          <Field label={tr('inquiry.destinationPort', 'Destination Port')}>
            <input
              type="text"
              value={destinationPort}
              onInput={(e) => setDestinationPort((e.target as HTMLInputElement).value)}
              class="input"
              placeholder={tr('inquiry.destinationPortPlaceholder', 'e.g. Rotterdam, NL')}
            />
          </Field>
          <Field label={tr('inquiry.applicationIndustry', 'Application Industry')}>
            <input
              type="text"
              value={applicationIndustry}
              onInput={(e) => setApplicationIndustry((e.target as HTMLInputElement).value)}
              class="input"
              placeholder={tr('inquiry.applicationIndustryPlaceholder', 'e.g. Chemical processing')}
            />
          </Field>
          <Field label={tr('inquiry.paymentTerms', 'Payment Terms')}>
            <input
              type="text"
              value={paymentTerms}
              onInput={(e) => setPaymentTerms((e.target as HTMLInputElement).value)}
              class="input"
              placeholder={tr('inquiry.paymentTermsPlaceholder', 'e.g. T/T 30% advance')}
            />
          </Field>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-3 gap-3 mt-4">
          <label class="flex items-center gap-2 text-[13px] text-gray-600 cursor-pointer">
            <input
              type="checkbox"
              checked={oemRequired}
              onChange={(e) => setOemRequired((e.target as HTMLInputElement).checked)}
              class="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
            />
            {tr('inquiry.oemRequired', 'OEM Service Required')}
          </label>
          <label class="flex items-center gap-2 text-[13px] text-gray-600 cursor-pointer">
            <input
              type="checkbox"
              checked={fobRequired}
              onChange={(e) => setFobRequired((e.target as HTMLInputElement).checked)}
              class="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
            />
            {tr('inquiry.fobRequired', 'FOB Quote')}
          </label>
          <label class="flex items-center gap-2 text-[13px] text-gray-600 cursor-pointer">
            <input
              type="checkbox"
              checked={cifRequired}
              onChange={(e) => setCifRequired((e.target as HTMLInputElement).checked)}
              class="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
            />
            {tr('inquiry.cifRequired', 'CIF Quote')}
          </label>
        </div>
      </fieldset>

      <fieldset>
        <legend class="text-sm font-semibold text-gray-700 mb-3">{tr('inquiry.attachments', 'Attachments (optional)')}</legend>
        <p class="text-[11px] text-gray-400 mb-2">{tr('inquiry.attachmentsHint', 'Upload spec sheets, drawings, or reference photos. PDF, PNG, JPG, DXF, DWG, XLSX up to 10MB each. Max 5 files.')}</p>

        {attachments.length > 0 && (
          <div class="space-y-1.5 mb-3">
            {attachments.map((att, i) => (
              <div key={att.r2Key} class="flex items-center gap-2 bg-gray-50 rounded-md px-3 py-1.5 text-[12px]">
                <span class="flex-1 truncate text-gray-700">{att.filename}</span>
                <span class="text-gray-400">{formatBytes(att.size)}</span>
                <button
                  type="button"
                  onClick={() => removeAttachment(i)}
                  class="text-gray-400 hover:text-red-500"
                  aria-label="Remove"
                >×</button>
              </div>
            ))}
          </div>
        )}

        {uploadError && (
          <div class="text-[12px] text-red-500 mb-2">{uploadError}</div>
        )}

        <label class="inline-flex items-center gap-2 px-4 py-2 text-[12px] border border-gray-200 rounded-md hover:border-gray-300 cursor-pointer">
          <span>{uploading ? tr('inquiry.uploading', 'Uploading…') : tr('inquiry.chooseFiles', 'Choose files')}</span>
          <input
            type="file"
            multiple
            accept=".pdf,.png,.jpg,.jpeg,.dxf,.dwg,.xlsx"
            class="hidden"
            disabled={uploading || attachments.length >= 5}
            onChange={onFileChange}
          />
        </label>
      </fieldset>

      {/* Honeypot 1 — hidden name field */}
      <div aria-hidden="true" style="position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden">
        <label>
          Leave empty:
          <input
            type="text"
            name="name_confirm"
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

      <div class="flex items-center justify-between gap-3">
        <p class="text-xs text-gray-400">{tr('inquiry.privacyAgree', 'By submitting you agree to our privacy policy.')}</p>
        <button
          type="submit"
          disabled={submitting || (!!turnstileSiteKey && !turnstileToken)}
          class="bg-blue-600 hover:bg-blue-700 text-white px-6 py-2.5 rounded-lg text-sm font-medium disabled:opacity-50"
        >{submitting ? tr('inquiry.submitting', 'Submitting…') : tr('inquiry.sendInquiry', 'Send Inquiry')}</button>
      </div>

      <style>{`
        .input {
          width: 100%;
          border: 1px solid #e5e7eb;
          border-radius: 0.375rem;
          padding: 0.5rem 0.75rem;
          font-size: 0.875rem;
        }
        .input:focus {
          outline: none;
          border-color: #2563eb;
        }
      `}</style>
    </form>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function Field({
  label,
  issue,
  children,
}: {
  label: string;
  issue?: string;
  children: preact.ComponentChildren;
}) {
  return (
    <label class="block">
      <span class="text-xs text-gray-500 mb-1.5 block">{label}</span>
      {children}
      {issue && <p class="text-xs text-red-500 mt-1">{issue}</p>}
    </label>
  );
}
