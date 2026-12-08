'use client';

import { PurchaseRating } from './purchase-rating';
import { CustomerHelp } from './customer-help';
import { CatalogCountdown } from './catalog-countdown';
import { useState, useEffect, useRef } from 'react';
import { Mail, X, CheckCircle2, Loader2, Send } from 'lucide-react';
import { VirtualKeyboard } from './virtual-keyboard';
import { SupportContact } from './support-contact';

interface ReceiptPromptProps {
  /** Vend API base URL (e.g. http://127.0.0.1:5001) */
  vendApiBase: string;
  sessionId: string;
  simulation?: boolean;
  balanceMessage?: string;
  /** Called when the prompt is dismissed (either skipped or after sending) */
  onDone: () => void;
  onExpire?: () => void;
}

type Phase = 'choice' | 'enter_email' | 'sending' | 'sent' | 'error';

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function ReceiptPrompt({ vendApiBase, sessionId, simulation = false, balanceMessage, onDone, onExpire = onDone }: ReceiptPromptProps) {
  const [phase, setPhase] = useState<Phase>('choice');
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  useEffect(() => {
    if (phase !== 'sent') return;
    const timer = setTimeout(() => doneRef.current(), 2500);
    return () => clearTimeout(timer);
  }, [phase]);
  const [email, setEmail] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const sendReceipt = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) {
      setErrorMsg('Adresse courriel invalide');
      return;
    }
    setErrorMsg(null);
    setPhase('sending');
    try {
      const res = await fetch(simulation ? '/api/admin/simulate-checkout' : `${vendApiBase}/receipt/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, sessionId, ...(simulation ? {action: 'email'} : {}) }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setPhase('sent');

      } else {
        setErrorMsg(data.error || 'Échec de l\'envoi');
        setPhase('error');
      }
    } catch {
      setErrorMsg('Impossible de contacter le serveur');
      setPhase('error');
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90 p-4">
      <div className="max-h-full w-full max-w-3xl overflow-y-auto rounded-3xl border border-slate-700 bg-slate-900 px-6 py-5 shadow-2xl">
        <CatalogCountdown onExpire={onExpire} floating/>
        {balanceMessage && <p role="status" className="mb-4 text-center text-xl font-bold text-green-300">{balanceMessage}</p>}
        {simulation && <p className="mb-4 text-center font-bold text-amber-300">Reçu de test — aucune vente réelle</p>}
        {phase === 'choice' && (
          <div className="flex flex-col items-start gap-3 text-white">
            <div className="rounded-xl bg-blue-950 px-3 py-2 text-blue-300"><Mail size={30}/></div>
            <div><h2 className="text-3xl font-bold">Voulez-vous un reçu ?</h2>
              <p lang="en" className="text-xl text-slate-300">Would you like a receipt?</p></div>
            <div className="mb-1 grid w-full grid-cols-2 gap-3">
              <button type="button" onClick={onDone} className="flex min-h-16 items-center justify-center gap-3 rounded-xl border border-slate-500 bg-slate-800 px-2 py-2 text-left">
                <X size={24}/><span><strong className="block text-xl">Non merci</strong><span lang="en">No thanks</span></span></button>
              <button type="button" onClick={()=>setPhase('enter_email')} className="flex min-h-16 items-center justify-center gap-3 rounded-xl border border-blue-400 bg-blue-600 px-2 py-2 text-left">
                <Mail size={24}/><span><strong className="block text-xl">Oui, par courriel</strong><span lang="en">Yes, by email</span></span></button>
            </div>
            <PurchaseRating key={sessionId} base={vendApiBase} session={sessionId} simulation={simulation}/>
            {!simulation && <div className="w-full text-center [&_button]:max-w-full"><CustomerHelp prominent session={sessionId}/></div>}
            <div className="w-full text-center leading-snug"><p>Vous aimeriez d’autres produits ? Envoyez-nous vos suggestions.</p>
              <p lang="en" className="text-sm text-slate-300">Is there a product you’d like to see? Send us your suggestions.</p>
              <p className="mt-1 text-lg font-bold text-blue-300">info@shakadistribution.ca</p></div>
          </div>
        )}

        {phase === 'enter_email' && (
          <div className="flex flex-col gap-4 text-white">
            <h2 className="text-2xl font-bold text-center">Votre adresse courriel</h2>
            <div className="rounded-xl border-2 border-slate-700 bg-slate-950 p-4">
              <p data-report-private className="text-2xl font-mono break-all min-h-[2rem]">
                {email || <span className="text-slate-500">exemple@email.com</span>}
              </p>
            </div>
            {errorMsg && (
              <p className="text-center text-red-400 font-medium">{errorMsg}</p>
            )}
            <VirtualKeyboard value={email} onChange={setEmail} emailMode />
            <div className="mt-2 flex gap-3">
              <button
                type="button"
                onClick={onDone}
                className="flex-1 rounded-2xl border-2 border-slate-600 bg-slate-800 py-4 text-lg font-semibold transition hover:bg-slate-700 active:scale-95"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={sendReceipt}
                disabled={!isValidEmail(email)}
                className="flex flex-[2] items-center justify-center gap-2 rounded-2xl border-2 border-blue-500 bg-blue-600 py-4 text-lg font-semibold transition hover:bg-blue-500 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Send className="h-5 w-5" />
                Envoyer le reçu
              </button>
            </div>
          </div>
        )}

        {phase === 'sending' && (
          <div className="flex flex-col items-center gap-4 py-8 text-white">
            <Loader2 className="h-16 w-16 animate-spin text-blue-400" />
            <p className="text-2xl font-semibold">Envoi du reçu...</p>
          </div>
        )}

        {phase === 'sent' && (
          <div className="flex flex-col items-center gap-4 py-8 text-white">
            <CheckCircle2 className="h-20 w-20 text-green-400" />
            <p className="text-2xl font-bold text-green-400">Demande de reçu enregistrée</p>
            <p data-report-private className="text-lg text-white/70">Le reçu sera transmis à {email}</p>
          </div>
        )}

        {phase === 'error' && (
          <div className="flex flex-col items-center gap-4 py-8 text-white">
            <X className="h-20 w-20 text-red-500" />
            <p className="text-2xl font-bold text-red-400">Échec de l'envoi</p>
            {errorMsg && <p className="text-white/70 text-center">{errorMsg}</p>}
            <p className="text-center"><SupportContact prominent session={sessionId}/></p>
            <div className="mt-4 flex gap-3">
              <button
                type="button"
                onClick={onDone}
                className="rounded-2xl border-2 border-slate-600 bg-slate-800 px-6 py-3 text-lg font-semibold transition hover:bg-slate-700"
              >
                Continuer
              </button>
              <button
                type="button"
                onClick={() => setPhase('enter_email')}
                className="rounded-2xl border-2 border-blue-500 bg-blue-600 px-6 py-3 text-lg font-semibold transition hover:bg-blue-500"
              >
                Réessayer
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
