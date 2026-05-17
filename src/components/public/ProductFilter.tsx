import { useState, useMemo } from 'preact/hooks';

interface Product {
  slug: string;
  title: string;
  description?: string;
  image?: string;
  tags: string[];
  featured?: boolean;
}

export default function ProductFilter({ products, t }: { products: Product[]; t: Record<string, string> }) {
  const [activeTag, setActiveTag] = useState<string | null>(null);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) for (const tag of p.tags) set.add(tag);
    return Array.from(set).sort();
  }, [products]);

  const filtered = useMemo(() => {
    if (!activeTag) return products;
    return products.filter((p) => p.tags.includes(activeTag));
  }, [products, activeTag]);

  return (
    <div>
      {allTags.length > 0 && (
        <div class="max-w-7xl mx-auto px-6 pt-8 pb-2 flex flex-wrap gap-2">
          <button
            class={`text-xs px-3 py-1 rounded transition ${
              activeTag === null
                ? 'bg-blue-600 text-white'
                : 'bg-gray-100 text-gray-500 hover:bg-blue-50 hover:text-blue-600'
            }`}
            onClick={() => setActiveTag(null)}
          >
            {t['products.all'] ?? 'All'}
          </button>
          {allTags.map((tag) => (
            <button
              key={tag}
              class={`text-xs px-3 py-1 rounded transition ${
                activeTag === tag
                  ? 'bg-blue-600 text-white'
                  : 'bg-gray-100 text-gray-500 hover:bg-blue-50 hover:text-blue-600'
              }`}
              onClick={() => setActiveTag(tag)}
            >
              {tag}
            </button>
          ))}
        </div>
      )}

      <section class="max-w-7xl mx-auto px-6 py-8">
        {filtered.length > 0 ? (
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filtered.map((p) => (
              <a
                href={`/products/${p.slug}`}
                class="group bg-white rounded-xl border border-gray-100 overflow-hidden hover:border-blue-300 hover:shadow-md transition"
              >
                {p.image ? (
                  <img src={p.image} alt={p.title} class="w-full h-48 object-cover bg-gray-50" loading="lazy" />
                ) : (
                  <div class="w-full h-48 bg-gray-100 flex items-center justify-center text-gray-300 text-4xl">
                    <svg class="w-10 h-10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round">
                      <path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/>
                    </svg>
                  </div>
                )}
                <div class="p-5">
                  <div class="flex items-start justify-between">
                    <h3 class="font-semibold text-gray-800 group-hover:text-blue-700 mb-1">{p.title}</h3>
                    {p.featured && <span class="text-[10px] bg-amber-50 text-amber-600 px-1.5 py-0.5 rounded ml-2 shrink-0">{t['products.featured'] ?? 'Featured'}</span>}
                  </div>
                  {p.description && <p class="text-sm text-gray-500 line-clamp-2 mt-1">{p.description}</p>}
                  {p.tags.length > 0 && (
                    <div class="flex flex-wrap gap-1 mt-3">
                      {p.tags.map((tag) => (
                        <span class="text-[10px] bg-gray-100 text-gray-400 px-2 py-0.5 rounded">{tag}</span>
                      ))}
                    </div>
                  )}
                </div>
              </a>
            ))}
          </div>
        ) : (
          <div class="text-center py-20 text-gray-400 text-sm">
            {t['products.empty'] ?? 'No products match this filter.'}
          </div>
        )}
      </section>
    </div>
  );
}