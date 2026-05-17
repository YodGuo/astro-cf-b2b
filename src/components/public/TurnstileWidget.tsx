import { useEffect, useRef, useState } from 'preact/hooks';

interface Props {
  siteKey: string;
  onToken: (token: string) => void;
  onExpire?: () => void;
}

declare global {
  interface Window {
    turnstile?: {
      render: (container: HTMLElement, options: {
        sitekey: string;
        callback: (token: string) => void;
        'expired-callback'?: () => void;
        theme?: 'light' | 'dark' | 'auto';
      }) => string;
      reset: (widgetId: string) => void;
      remove: (widgetId: string) => void;
    };
  }
}

export default function TurnstileWidget({ siteKey, onToken, onExpire }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const [ready, setReady] = useState(false);
  const [available, setAvailable] = useState(true);

  useEffect(() => {
    if (!siteKey) {
      setAvailable(false);
      return;
    }

    const check = () => {
      if (window.turnstile && containerRef.current) {
        setReady(true);
      }
    };

    if (window.turnstile) {
      setReady(true);
      return;
    }

    const timer = setInterval(check, 200);
    const timeout = setTimeout(() => {
      clearInterval(timer);
      setAvailable(false);
    }, 5000);

    return () => {
      clearInterval(timer);
      clearTimeout(timeout);
    };
  }, [siteKey]);

  useEffect(() => {
    if (!ready || !containerRef.current || !window.turnstile) return;

    if (widgetId.current) {
      window.turnstile.remove(widgetId.current);
    }

    widgetId.current = window.turnstile.render(containerRef.current, {
      sitekey: siteKey,
      callback: (token: string) => onToken(token),
      'expired-callback': () => {
        widgetId.current = null;
        onExpire?.();
      },
    });
  }, [ready, siteKey, onToken, onExpire]);

  if (!available || !siteKey) return null;

  return (
    <div class="turnstile-container min-h-[65px] flex items-center justify-center">
      <div ref={containerRef} />
    </div>
  );
}