// Capture the kiosk viewport only. Payment QR codes and customer input stay out of the image.
export async function reportScreen(): Promise<string | undefined> {
  if (typeof document === 'undefined') return;
  try {
    const {default: render} = await import('html2canvas-pro');
    const canvas = await render(document.body, {
      width: window.innerWidth, height: window.innerHeight,
      x: window.scrollX, y: window.scrollY,
      scale: Math.min(1, 1200 / window.innerWidth), imageTimeout: 1500, logging: false,
      ignoreElements: element => element.matches('input,textarea,select,iframe,video,[data-report-private],.report-dialog,.report-overlay'),
    });
    const jpeg = canvas.toDataURL('image/jpeg', 0.65).split(',')[1];
    if (jpeg && jpeg.length <= 640000) return jpeg;
  } catch { /* A missing screenshot must not prevent a report. */ }
}
