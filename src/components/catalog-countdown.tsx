'use client';
import { useEffect, useRef, useState } from 'react';

/** Only customer input renews the deadline. Network polling and renders do not. */
export function CatalogCountdown({onExpire, floating = false}: {onExpire: () => void; floating?: boolean}) {
  const callback = useRef(onExpire);
  callback.current = onExpire;
  const [seconds, setSeconds] = useState(60);
  useEffect(() => {
    let deadline: number;
    let expiry: ReturnType<typeof setTimeout>;
    let closed = false;
    const expire = () => {
      if (closed) return;
      closed = true;
      callback.current();
    };
    const renew = () => {
      if (closed) return;
      clearTimeout(expiry);
      deadline = Date.now() + 60000;
      setSeconds(60);
      expiry = setTimeout(expire, 60000);
    };
    renew();
    const tick = setInterval(() => setSeconds(Math.max(0, Math.ceil((deadline - Date.now()) / 1000))), 1000);
    const events = ['pointerdown','keydown','input'];
    for (const event of events) globalThis.document?.addEventListener(event, renew, true);
    return () => {
      closed = true;
      clearTimeout(expiry);
      clearInterval(tick);
      for (const event of events) globalThis.document?.removeEventListener(event, renew, true);
    };
  }, []);
  return <p data-catalog-countdown="" role="timer" className={floating ? 'pointer-events-none fixed right-2 top-2 z-[160] rounded-lg bg-slate-950/95 px-3 py-1 text-right text-sm text-white' : 'text-center text-sm'}>
    <span lang="fr-CA" className="font-semibold">Retour aux produits dans {seconds} s</span>
    <span lang="en-CA" className="block">Back to products in {seconds}s</span>
  </p>;
}
