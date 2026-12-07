import { ArrowLeft, ArrowRight } from 'lucide-react';

export function RefundReaderPrompt({ amount, location = '' }: { amount: number; location?: string }) {
  const left = /\b(gauche|left)\b/i.test(location);
  const right = /\b(droite|right)\b/i.test(location);
  const Arrow = left ? ArrowLeft : ArrowRight;
  const formatted = (amount / 100).toLocaleString('fr-CA', { style: 'currency', currency: 'CAD' });
  const readerFr = left ? 'au terminal à gauche' : right ? 'au terminal à droite' : 'au terminal';
  const readerEn = left ? 'on the reader to your left' : right ? 'on the reader to your right' : 'on the reader';

  return (
    <section role="status" className="mx-auto grid w-full max-w-2xl gap-3 rounded-2xl border-2 border-amber-300 bg-slate-950 p-4 text-center text-white sm:p-6">
      <p className="text-base">Article non reçu / Item not received</p>
      <div className="relative grid min-h-20 items-center px-16 sm:px-24">
        <div>
          <p className="text-lg font-semibold text-amber-300">Remboursement Interac / Interac refund</p>
          <strong className="text-4xl sm:text-5xl">{formatted}</strong>
        </div>
        <Arrow aria-hidden="true" strokeWidth={3} className={'absolute h-16 w-16 text-amber-300 motion-safe:animate-pulse sm:h-20 sm:w-20 ' + (left ? 'left-0' : 'right-0')} />
      </div>
      <p lang="fr-CA" className="text-2xl font-bold leading-tight sm:text-3xl">
        Pour recevoir votre remboursement, insérez ou tapez la même carte {readerFr}.
      </p>
      <p lang="en-CA" className="text-xl leading-tight">
        To receive your refund, insert or tap the same card {readerEn}.
      </p>
    </section>
  );
}
