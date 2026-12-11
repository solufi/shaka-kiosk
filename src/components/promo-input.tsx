'use client';

import { CatalogCountdown } from './catalog-countdown';
import { useState, useEffect, useRef } from 'react';
import { Tag, Check, X, Loader2 } from 'lucide-react';
import { PromoScanner } from './promo-scanner';
import { VirtualKeyboard } from './virtual-keyboard';
import { SupportContact } from './support-contact';
import { PaymentMethodButton } from './payment-method-button';

const FLEET_URL =
  process.env.NEXT_PUBLIC_FLEET_URL || 'https://fleet.shakadistribution.ca';

export interface AppliedPromo {
  code: string;
  discountType: 'percent' | 'fixed';
  discountValue: number; // percent (0-100) or dollars
  promoId: string;
  creditBalanceCents?: number;
  // Code family. 'corporate' codes are subsidized by an employer: the
  // discount equals the employer's share and a CorporateUsage row must be
  // recorded at vend time so the company is invoiced.
  kind: 'promo' | 'corporate';
  // Corporate-only metadata
  subsidyPercent?: number;
  companyName?: string;
  employeeName?: string;
}

interface PromoInputProps {
  machineId: string;
  /** Currently applied promo (null = none) */
  applied: AppliedPromo | null;
  onApply: (promo: AppliedPromo) => void;
  onRemove: () => void;
  /** Disable input (e.g. during payment) */
  disabled?: boolean;
  corporateOnly?: boolean;
  paymentOption?: boolean;
}

export function PromoInput({
  machineId,
  applied,
  onApply,
  onRemove,
  disabled = false,
  corporateOnly = false,
  paymentOption = false,
}: PromoInputProps) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [validating, setValidating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [scanning, setScanning] = useState(false);
  const generation = useRef(0);
  const pending = useRef(false);
  const scanId = useRef('');
  function endScan(reason?: string) {
    const id = scanId.current;
    scanId.current = '';
    if (id && reason) {
      void fetch('/api/attempts', {method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id,reason}),keepalive:true}).catch(()=>{});
    }
    return id;
  }
  useEffect(() => () => { generation.current++; endScan('qr_cancel'); }, []);
  const dismiss = () => {
    generation.current++;
    pending.current = false;
    endScan("qr_cancel");
    setScanning(false);setOpen(false);setCode('');setError(null);setValidating(false);
  };
  const validate = async (value: string, scan?: string) => {
    const clean = value.trim().toUpperCase();
    if (!clean || pending.current) return;
    pending.current = true;
    const attempt = ++generation.current;
    const attemptId = scan || crypto.randomUUID();
    setValidating(true);
    setError(null);
    try {
      const res = await fetch('/api/machine/corporate/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: clean, machineId, redeem: false, attemptId,
          source: scan ? 'qr' : corporateOnly ? 'company' : 'manual' }),
        signal: AbortSignal.timeout(18000),
      });
      const data = await res.json();
      if (attempt !== generation.current) return;
      if (data.ok && data.valid) {
        if (data.kind === 'corporate') {
          // Corporate code: the discount is the employer's subsidy share.
          // The validate-only response has no `code` field, so reuse the
          // entered code (needed later to record the redemption).
          const pct = Number(data.subsidyPercent ?? data.discountValue ?? 0);
          onApply({
            code: clean,
            discountType: 'percent',
            discountValue: pct,
            promoId: '',
            kind: 'corporate',
            subsidyPercent: pct,
            companyName: data.companyName,
            employeeName: data.employeeName,
          });
        } else if(corporateOnly){
          setError('Entrez un code de compte Shaka. / Enter a Shaka account code.');return;
        } else {
          // Standard promo. The server uses "percentage" | "fixed"; normalize
          // to the local 'percent' | 'fixed' shape.
          onApply({
            code: data.code,
            discountType: data.discountType === 'percentage' ? 'percent' : 'fixed',
            discountValue: data.discountValue,
            promoId: data.promoId,
            ...(data.discountType === "credit" ? {creditBalanceCents:data.balanceCents} : {}),
            kind: 'promo',
          });
        }
        setOpen(false);
        setCode('');
      } else {
        setError(corporateOnly ? 'Code refusé. Vérifiez votre code. / Code declined. Please check your code.' : data.error || 'Code invalide / Invalid code');
      }
    } catch {
      if (attempt === generation.current) setError('Impossible de joindre le serveur. / Unable to reach the server.');
    } finally {
      if (attempt === generation.current) { pending.current = false; setValidating(false); }
    }
  };

  if (applied) {
    const label =
      applied.creditBalanceCents !== undefined
        ? `Solde / Balance · ${(applied.creditBalanceCents / 100).toLocaleString('fr-CA',{style:'currency',currency:'CAD'})}`
        : applied.discountType === 'percent'
        ? `-${applied.discountValue}%`
        : `-$${applied.discountValue.toFixed(2)}`;
    return (
      <div className="flex w-full items-center justify-between rounded-lg border-2 border-green-500/40 bg-green-500/10 px-3 py-2">
        <div className="flex items-center gap-2 text-sm">
          <Check className="h-4 w-4 text-green-500" />
          <span data-report-private className="font-mono font-semibold">{applied.code}</span>
          {applied.kind === 'corporate' && applied.companyName && (
            <span className="text-muted-foreground">· {applied.companyName}</span>
          )}
          <span className="text-green-600 font-bold">
            {applied.kind === 'corporate' && applied.discountValue >= 100
              ? 'Gratuit'
              : label}
          </span>
        </div>
        <button
          type="button"
          onClick={onRemove}
          disabled={disabled}
          className="text-muted-foreground hover:text-destructive transition disabled:opacity-50"
          aria-label="Retirer le code promo"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  }

  if (!open) {
    if (paymentOption) {
      return <PaymentMethodButton icon={Tag} french="Code promo ou crédit"
        english="Promo or credit code" disabled={disabled} onClick={() => setOpen(true)} />;
    }
    if (corporateOnly) {
      return <PaymentMethodButton icon={Tag} french="Code personnel ou d’entreprise"
        english="Personal or company code" disabled={disabled} onClick={() => setOpen(true)} />;
    }
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={disabled}
        className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-orange-500 bg-orange-50 px-3 py-3 text-base font-bold text-orange-950 transition hover:bg-orange-100 disabled:opacity-50"
      >
        <Tag className="h-4 w-4" />
        <span>Code promo ou crédit <span lang="en" className="block text-sm font-medium">Promo or credit code</span></span>
      </button>
    );
  }

  return (
    <div className="fixed inset-0 z-[55] flex items-center justify-center bg-black/85 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="code-prompt-title" className="max-h-full w-full max-w-2xl overflow-y-auto rounded-3xl bg-slate-900 p-6 shadow-2xl">
        <div className="flex flex-col gap-4 text-white">
          {!paymentOption && !corporateOnly && <CatalogCountdown onExpire={dismiss}/>}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Tag className="h-6 w-6 text-orange-400" />
              <h3 id="code-prompt-title" className="text-2xl font-bold">{corporateOnly?'Code de compte Shaka':'Code promo ou crédit'} <span lang="en" className="text-xl font-medium">/ {corporateOnly?'Shaka account code':'Promo or credit code'}</span></h3>
            </div>
            <button
              type="button"
              onClick={dismiss}
              className="rounded-full p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
              aria-label="Fermer / Close"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="rounded-xl border-2 border-slate-700 bg-slate-950 p-4">
            <p data-report-private className="text-3xl font-mono font-bold tracking-widest text-center min-h-[2.5rem]">
              {code || <span className="text-slate-600">CODE</span>}
            </p>
          </div>
          {error && (
            <p role="alert" className="text-center text-red-400 font-medium">{error}<SupportContact/></p>
          )}
          {!corporateOnly && !validating && (scanning ? <PromoScanner
            onRead={value => {
              const id = endScan();
              if (!id) return;
              setCode(value); setScanning(false);
              void validate(value, id);
            }}
            onFailure={(reason, message) => {
              if (!endScan(reason)) return;
              setScanning(false); setError(message);
            }}
            onCancel={() => {endScan('qr_cancel'); setScanning(false);}}/> :
            <button type="button" className="rounded-xl bg-orange-500 p-3 text-lg font-bold text-slate-950" onClick={()=>{scanId.current = crypto.randomUUID(); setCode(""); setError(null); setScanning(true);}}>
              Scanner le QR du crédit / Scan credit QR
            </button>)}
          {!scanning && !validating && <VirtualKeyboard value={code} onChange={(v) => setCode(v.toUpperCase())} uppercase />}
          <button
            type="button"
            onClick={() => void validate(code)}
            disabled={scanning || !code.trim() || validating}
            className="flex items-center justify-center gap-2 rounded-2xl border-2 border-orange-500 bg-orange-600 py-4 text-lg font-semibold transition hover:bg-orange-500 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {validating ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                Vérification… / Checking…
              </>
            ) : (
              <>
                <Check className="h-5 w-5" />
                Appliquer / Apply
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
