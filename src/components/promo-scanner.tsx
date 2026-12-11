'use client';

import { useEffect, useRef } from 'react';

interface Props {
  onRead: (code: string) => void;
  onFailure: (reason: "qr_invalid" | "qr_unread" | "qr_camera", message: string) => void;
  onCancel: () => void;
}

export function PromoScanner({ onRead, onCancel, onFailure }: Props) {
  const read = useRef(onRead);
  read.current = onRead;
  const failure = useRef(onFailure);
  failure.current = onFailure;
  useEffect(() => {
    const controller = new AbortController();
    const deadline = Date.now() + 20000;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let sawFrame = false;
    async function scan() {
      try {
        const { default: decode } = await import('jsqr');
        if (stopped) return;
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(4000)]);
        const response = await fetch('http://127.0.0.1:5002/camera/1/snapshot', {cache:'no-store', signal});
        if (response.ok) {
          const frame = await createImageBitmap(await response.blob());
          try {
            if (stopped) return;
            const canvas = document.createElement('canvas');
            canvas.width = Math.min(frame.width, 640);
            canvas.height = Math.round(canvas.width * frame.height / frame.width);
            const ctx = canvas.getContext('2d', {willReadFrequently:true});
            if (ctx) {
              ctx.drawImage(frame, 0, 0, canvas.width, canvas.height);
              sawFrame = true;
              const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const result = decode(pixels.data, pixels.width, pixels.height);
              const code = result && /^SHAKA:([A-Z0-9]{1,6})$/.exec(result.data)?.[1];
              if (code) { read.current(code); return; }
              if (result) {
                failure.current('qr_invalid', 'QR non reconnu. Utilisez le QR du crédit Shaka. / Use your Shaka credit QR.');
                return;
              }
            }
          } finally { frame.close(); }
        }
      } catch { /* A busy camera may be available on the next frame. */ }
      if (stopped) return;
      if (Date.now() < deadline) timer = setTimeout(scan, 550);
      else failure.current(sawFrame ? 'qr_unread' : 'qr_camera', sawFrame ? 'QR non lu. Entrez le code. / QR not read. Enter the code.' :
        'Caméra indisponible. Entrez le code. / Camera unavailable. Enter the code.');
    }
    void scan();
    return () => { stopped = true; clearTimeout(timer); controller.abort(); };
  }, []);
  return <div className="space-y-2 text-center"><p role="status">Présentez le QR du crédit à la caméra extérieure. / Show your credit QR to the outside camera.</p>
    <button type="button" className="rounded-lg border px-4 py-2" onClick={onCancel}>
      Entrer le code / Enter code
    </button></div>;
}
