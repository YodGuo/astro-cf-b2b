import { useState, useEffect, useCallback } from 'preact/hooks';

interface Product {
  slug: string;
  title: string;
  image?: string;
  specs?: { label: string; value: string }[];
}

const MAX_COMPARE = 4;
const STORAGE_KEY = 'b2b-compare-products';

function loadFromStorage(): Product[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveToStorage(products: Product[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(products));
}

export default function ProductCompareBar() {
  const [products, setProducts] = useState<Product[]>([]);

  useEffect(() => {
    setProducts(loadFromStorage());

    const handler = (e: CustomEvent<Product & { action: 'add' | 'remove' }>) => {
      setProducts((prev) => {
        let next: Product[];
        if (e.detail.action === 'add') {
          if (prev.find((p) => p.slug === e.detail.slug)) return prev;
          if (prev.length >= MAX_COMPARE) return prev;
          next = [...prev, { slug: e.detail.slug, title: e.detail.title, image: e.detail.image, specs: e.detail.specs }];
        } else {
          next = prev.filter((p) => p.slug !== e.detail.slug);
        }
        saveToStorage(next);
        return next;
      });
    };

    window.addEventListener('b2b-compare', handler as EventListener);
    return () => window.removeEventListener('b2b-compare', handler as EventListener);
  }, []);

  const remove = useCallback((slug: string) => {
    setProducts((prev) => {
      const next = prev.filter((p) => p.slug !== slug);
      saveToStorage(next);
      return next;
    });
  }, []);

  const clearAll = useCallback(() => {
    setProducts([]);
    saveToStorage([]);
  }, []);

  if (products.length === 0) return null;

  const compareUrl = `/compare?p=${products.map((p) => p.slug).join(',')}`;

  return (
    <div class="fixed bottom-0 left-0 right-0 z-50 bg-white border-t border-gray-200 shadow-lg">
      <div class="max-w-7xl mx-auto px-4 py-3 flex items-center gap-3">
        <span class="text-xs text-gray-500 shrink-0">
          Compare ({products.length}/{MAX_COMPARE})
        </span>
        <div class="flex items-center gap-2 flex-1 overflow-x-auto">
          {products.map((p) => (
            <div key={p.slug} class="flex items-center gap-1.5 bg-gray-50 rounded-lg px-2 py-1 shrink-0">
              {p.image && <img src={p.image} alt="" class="w-5 h-5 rounded object-cover" />}
              <span class="text-xs text-gray-700 truncate max-w-[100px]">{p.title}</span>
              <button
                onClick={() => remove(p.slug)}
                class="text-gray-400 hover:text-gray-600 ml-0.5"
                aria-label={`Remove ${p.title}`}
              >
                <svg class="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M18 6 6 18M6 6l12 12"/>
                </svg>
              </button>
            </div>
          ))}
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <button onClick={clearAll} class="text-xs text-gray-500 hover:text-gray-700">
            Clear
          </button>
          <a
            href={compareUrl}
            class="inline-flex items-center bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium px-3 py-1.5 rounded-lg transition-colors"
          >
            Compare
          </a>
        </div>
      </div>
    </div>
  );
}

export function AddToCompareButton({ product }: { product: Product }) {
  const [added, setAdded] = useState(false);

  useEffect(() => {
    const stored = loadFromStorage();
    setAdded(stored.some((p) => p.slug === product.slug));
  }, [product.slug]);

  const toggle = () => {
    const action = added ? 'remove' : 'add';
    window.dispatchEvent(new CustomEvent('b2b-compare', { detail: { ...product, action } }));
    setAdded(!added);
  };

  return (
    <button
      onClick={toggle}
      class={`inline-flex items-center gap-1 text-xs font-medium px-3 py-1.5 rounded-lg border transition-colors ${
        added
          ? 'bg-blue-50 border-blue-300 text-blue-700 hover:bg-blue-100'
          : 'bg-white border-gray-300 text-gray-600 hover:border-gray-400 hover:bg-gray-50'
      }`}
    >
      <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        {added ? (
          <path d="M20 6 9 17l-5-5"/>
        ) : (
          <>
            <path d="M12 5v14M5 12h14"/>
          </>
        )}
      </svg>
      {added ? 'Added' : 'Compare'}
    </button>
  );
}