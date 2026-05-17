import { useEffect, useState } from 'preact/hooks';

interface BasketItem {
  productSlug: string;
  productName: string;
  quantity: number;
}

const STORAGE_KEY = 'b2b_inquiry_basket';

function load(): BasketItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as BasketItem[];
  } catch {
    return [];
  }
}

function save(items: BasketItem[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

async function syncToServer(items: BasketItem[]) {
  try {
    const res = await fetch('/api/account/basket', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
      credentials: 'include',
    });
    if (!res.ok && res.status !== 401) {
      console.warn('Basket sync failed:', res.status);
    }
  } catch {
    // Silently fail — basket still works offline
  }
}

async function fetchServerBasket(): Promise<BasketItem[] | null> {
  try {
    const res = await fetch('/api/account/basket', { credentials: 'include' });
    if (!res.ok) return null;
    const data = await res.json();
    return data.items ?? [];
  } catch {
    return null;
  }
}

async function isLoggedIn(): Promise<boolean> {
  try {
    const res = await fetch('/api/auth/get-session', { credentials: 'include' });
    return res.ok;
  } catch {
    return false;
  }
}

export default function BasketIcon() {
  const [items, setItems] = useState<BasketItem[]>([]);

  useEffect(() => {
    async function init() {
      const local = load();
      const loggedIn = await isLoggedIn();

      if (loggedIn) {
        const serverItems = await fetchServerBasket();
        if (serverItems && serverItems.length > 0) {
          // Merge: server takes precedence, add local-only items
          const serverSlugs = new Set(serverItems.map((i) => i.productSlug));
          const localOnly = local.filter((i) => !serverSlugs.has(i.productSlug));
          const merged = [...serverItems, ...localOnly];
          setItems(merged);
          save(merged);
          syncToServer(merged);
        } else if (local.length > 0) {
          // No server basket yet, push local to server
          setItems(local);
          syncToServer(local);
        } else {
          setItems([]);
        }
      } else {
        setItems(local);
      }
    }

    init();

    const handler = () => {
      const local = load();
      setItems(local);
    };
    window.addEventListener('storage', handler);
    window.addEventListener('basket-updated', handler);
    return () => {
      window.removeEventListener('storage', handler);
      window.removeEventListener('basket-updated', handler);
    };
  }, []);

  if (items.length === 0) return null;

  return (
    <a
      href="/inquiry"
      class="relative inline-flex items-center text-sm text-gray-600 hover:text-blue-600"
      title="Inquiry Basket"
    >
      <span class="text-base">🛒</span>
      <span class="absolute -top-1.5 -right-2 bg-blue-600 text-white text-[10px] w-4.5 h-4.5 rounded-full flex items-center justify-center font-bold leading-none">
        {items.length}
      </span>
    </a>
  );
}

export function addToBasket(slug: string, name: string, quantity = 1) {
  const items = load();
  const found = items.find((it) => it.productSlug === slug);
  if (found) {
    found.quantity += quantity;
  } else {
    items.push({ productSlug: slug, productName: name, quantity });
  }
  save(items);
  syncToServer(items);
  window.dispatchEvent(new CustomEvent('basket-updated'));
}

export function removeFromBasket(slug: string) {
  const items = load().filter((it) => it.productSlug !== slug);
  save(items);
  syncToServer(items);
  window.dispatchEvent(new CustomEvent('basket-updated'));
}

export function clearBasket() {
  save([]);
  syncToServer([]);
  window.dispatchEvent(new CustomEvent('basket-updated'));
}

export function getBasketItems(): BasketItem[] {
  return load();
}
