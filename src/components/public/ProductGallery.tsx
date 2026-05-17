import { useState, useCallback, useEffect } from 'preact/hooks';

interface Props {
  images: string[];
  alt: string;
}

export default function ProductGallery({ images, alt }: Props) {
  const [active, setActive] = useState(0);
  const [lightbox, setLightbox] = useState(false);

  const open = useCallback((idx: number) => {
    setActive(idx);
    setLightbox(true);
  }, []);

  const close = useCallback(() => setLightbox(false), []);

  const prev = useCallback(() => {
    setActive((a) => (a > 0 ? a - 1 : images.length - 1));
  }, [images.length]);

  const next = useCallback(() => {
    setActive((a) => (a < images.length - 1 ? a + 1 : 0));
  }, [images.length]);

  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowLeft') prev();
      if (e.key === 'ArrowRight') next();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [lightbox, close, prev, next]);

  if (images.length === 0) return null;

  return (
    <>
      <div class="space-y-3">
        <div class="relative overflow-hidden rounded-xl bg-gray-100 cursor-pointer" onClick={() => open(active)}>
          <img
            src={images[active]}
            alt={`${alt} - ${active + 1}`}
            class="w-full object-cover max-h-[400px]"
            loading="lazy"
          />
          {images.length > 1 && (
            <div class="absolute bottom-2 right-2 bg-black/50 text-white text-[11px] px-2 py-0.5 rounded">
              {active + 1} / {images.length}
            </div>
          )}
        </div>
        {images.length > 1 && (
          <div class="flex gap-2 overflow-x-auto pb-1">
            {images.map((img, i) => (
              <button
                key={img}
                type="button"
                onClick={() => setActive(i)}
                class={`shrink-0 w-16 h-16 rounded-md overflow-hidden border-2 transition ${
                  i === active ? 'border-blue-500' : 'border-gray-200 hover:border-gray-300'
                }`}
              >
                <img src={img} alt={`${alt} thumbnail ${i + 1}`} class="w-full h-full object-cover" loading="lazy" />
              </button>
            ))}
          </div>
        )}
      </div>

      {lightbox && (
        <div
          class="fixed inset-0 z-50 bg-black/90 flex items-center justify-center"
          onClick={close}
        >
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); close(); }}
            class="absolute top-4 right-4 text-white text-2xl hover:text-gray-300 z-10"
            aria-label="Close"
          >×</button>

          {images.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); prev(); }}
                class="absolute left-4 top-1/2 -translate-y-1/2 text-white text-3xl hover:text-gray-300 z-10"
                aria-label="Previous"
              >‹</button>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); next(); }}
                class="absolute right-4 top-1/2 -translate-y-1/2 text-white text-3xl hover:text-gray-300 z-10"
                aria-label="Next"
              >›</button>
            </>
          )}

          <img
            src={images[active]}
            alt={`${alt} - ${active + 1}`}
            class="max-w-[90vw] max-h-[85vh] object-contain"
            onClick={(e) => e.stopPropagation()}
          />

          {images.length > 1 && (
            <div class="absolute bottom-4 left-1/2 -translate-x-1/2 text-white text-sm bg-black/50 px-3 py-1 rounded">
              {active + 1} / {images.length}
            </div>
          )}
        </div>
      )}
    </>
  );
}