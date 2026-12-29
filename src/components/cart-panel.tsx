'use client';
import {confirmedCardBlock, contactMessage} from '@/lib/card-block';
import { CatalogCountdown } from './catalog-countdown';
import { SettlementNotice } from "./settlement-notice";
import {QRCodeSVG} from 'qrcode.react';
import { refundMessage, settlePayment, type RefundDetails } from '@/lib/payment-settlement';
import {fridgeAccessTimeoutMs,pendingDoorStep,type DoorStep} from '@/lib/fridge-instructions';
import {FridgeDoorPrompt} from './fridge-door-prompt';
import {belowCardMinimum,cartPricing,productSellingCents,productDepositCents} from '@/lib/cart-pricing';
import { ProductPhoto } from './product-photo';
import { useTestMode } from './test-mode';
import { SimulatedCheckout } from './simulated-checkout';
import {EmployeeCartPanel} from './employee-cart-panel';
import { useState, useEffect, useCallback, useRef } from 'react';
import type { CartItem, Product } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  CreditCard,
  QrCode,
  MinusCircle,
  PlusCircle,
  Trash2,
  XCircle,
  Loader2,
  CheckCircle,
  Package,
} from 'lucide-react';
import { PromoInput, type AppliedPromo } from './promo-input';
import { PaymentMethodButton } from './payment-method-button';
import { CustomerHelp } from './customer-help';
import { CheckoutGift } from "./checkout-gift";
import { ReceiptPrompt } from './receipt-prompt';
import {reportLocalAttempt} from '@/lib/report-local-attempt';
import { SupportContact } from './support-contact';
import {VirtualKeyboard} from './virtual-keyboard';
import { flushRedemptions } from '@/lib/corporate-queue';

const MACHINE_ID =
  (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_MACHINE_ID) ||
  'default';

const cartMoney = new Intl.NumberFormat('fr-CA', {style:'currency',currency:'CAD'});

const REDEMPTION_FLUSH_INTERVAL_MS = 60000;
const PAYMENT_POLL_INTERVAL_MS = 1000;
const SUCCESS_DISPLAY_MS = 8000;

function getVendApiBase(): string {
  return '/api/machine';
}

interface PlaceholderImage {
  id: string;
  description: string;
  imageUrl: string;
  imageHint: string;
}

export interface CartPanelProps {
  cartItems: CartItem[];
  onUpdateQuantity: (productId: string, newQuantity: number) => void;
  onRemoveItem: (productId: string) => void;
  onClearCart: () => void;
  onPurchase: () => void;
}

type PaymentState =
  | 'idle'
  | 'starting'
  | 'checking_start'
  | 'waiting'
  | 'approved'
  | 'dispensing'
  | 'success_normal'
  | 'vend_failed'
  | 'payment_ended'
  | 'denied'
  | 'timeout';

// Cancel only an unpaid prompt identified as belonging to the abandoned checkout.
async function cancelAbandonedStart(requestId: string) {
  try {
    const base = getVendApiBase();
    const response = await fetch(base + '/stripe/status', {cache:'no-store', signal:AbortSignal.timeout(6000)});
    const status = await response.json();
    const session = status.session;
    if (response.ok && status.state === 'waiting_payment' && session?.checkout_request_id === requestId &&
        session.session_id && !session.captured_amount && !session.recovery_required && !session.settlement_complete) {
      await fetch(base + '/stripe/cancel', {method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({sessionId:session.session_id}), signal:AbortSignal.timeout(6000)});
    }
  } catch { /* The agent retains unresolved payments and enforces its own timeout. */ }
}

type FundingConfig={enabled:boolean;available?:boolean;identification?:'none'|'employee-number';companyName?:string;onlineCheckout?:boolean;corporateCodes?:boolean;readerOnline?:boolean};
function RetailCartPanel({
  cartItems,
  onUpdateQuantity,
  onRemoveItem,
  onClearCart,
  onPurchase,funding,onBusyChange,
}: CartPanelProps&{funding?:FundingConfig;onBusyChange?:(busy:boolean)=>void}) {
  const testMode = useTestMode();
  const funded=!testMode.active&&funding?.enabled===true;
  const [employeeNumber,setEmployeeNumber]=useState(''),[numberOpen,setNumberOpen]=useState(false);
  const closeNumberPrompt=()=>{setNumberOpen(false);setEmployeeNumber('');};
  const needsNumber=funded&&funding?.identification==='employee-number';
  const [testCart,setTestCart] = useState<CartItem[] | null>(null);
  const [appliedPromo, setAppliedPromo] = useState<AppliedPromo | null>(null);
  const amounts=cartPricing(cartItems,testMode.active?null:appliedPromo,funded);
  const subtotal=amounts.subtotalCents/100,discount=amounts.discountCents/100,total=amounts.totalCents/100,discountCents=amounts.discountCents;

  const smallBalance = !testMode.active && belowCardMinimum(amounts.totalCents);
  const minimumNotice = smallBalance && (
    <div role="alert" className="w-full rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950">
      <p className="font-bold">Paiement par carte de 0,50 $ minimum</p>
      <p>Ajoutez un article ou modifiez votre commande.</p>
      <p lang="en" className="mt-1"><strong>Minimum card payment is $0.50.</strong> Add an item or change your order.</p>
    </div>
  );
  const [chooseMethod,setChooseMethod]=useState(false);
  const [channel,setChannel]=useState<'qr'|'terminal'>('terminal');
  const [qrUrl,setQrUrl]=useState('');
  const qrRequest=useRef('');
  const cancelRequested=useRef(false);
  const [paymentState, setPaymentState] = useState<PaymentState>('idle');
  useEffect(()=>{onBusyChange?.(paymentState!=='idle');return()=>onBusyChange?.(false);},[paymentState,onBusyChange]);
  useEffect(()=>{if(!cartItems.length||!needsNumber){setEmployeeNumber('');setNumberOpen(false);}},[cartItems.length,needsNumber]);

  const [readerLocation, setReaderLocation] = useState('');
  const readerIsOnLeft = /\bgauche\b/i.test(readerLocation);
  const readerEnglish = readerIsOnLeft ? 'at the reader on the machine to your left'
    : /\bdroite\b/i.test(readerLocation) ? 'at the reader on the machine to your right'
    : readerLocation ? `at the card reader on ${readerLocation}` : 'at the card reader';
  const ReaderArrow = readerIsOnLeft ? ArrowLeft : ArrowRight;
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [reopenState,setReopenState] = useState<string>();
  const [doorStep,setDoorStep]=useState<DoorStep|null>(null);
  const [showReceipt,setShowReceipt]=useState(false);
  const [reportOpen,setReportOpen]=useState(false);
  useEffect(()=>{
    if(reportOpen || (doorStep!=='closed' && doorStep!=='customer_received'))return;
    const timer=setTimeout(()=>setShowReceipt(true),3000);
    return ()=>clearTimeout(timer);
  },[doorStep,reportOpen]);
  const [readerRefund,setReaderRefund]=useState<RefundDetails>();
  const [settlementMessage, setSettlementMessage] = useState('');
  const [dispensingItem, setDispensingItem] = useState<string>('');
  const [placeholderImages, setPlaceholderImages] = useState<PlaceholderImage[]>([]);
  const [receiptDismissed, setReceiptDismissed] = useState(false);
  const handledRef = useRef(false);
  const checkoutGeneration = useRef(0);
  const startingRequest = useRef('');
  useEffect(() => () => { checkoutGeneration.current++; startingRequest.current = ''; }, []);
  const expiredStart = useRef('');
  const startingPayment = useRef(false);
  const purchaseIdRef = useRef('');
  const [supportSession,setSupportSession]=useState<string>();
  const cartSnapshotRef = useRef<CartItem[]>([]);
  const [finalCreditBalance,setFinalCreditBalance]=useState<number | null>(null);
  const creditCode=appliedPromo?.creditBalanceCents !== undefined ? appliedPromo.code : undefined;
  useEffect(()=>{
    if(creditCode && paymentState==='idle' && cartItems.length===0) setAppliedPromo(null);
  },[creditCode,paymentState,cartItems.length]);
  const showCreditReceipt=!!creditCode && (paymentState==='success_normal' || paymentState==='vend_failed');
  useEffect(()=>{
    if(!showCreditReceipt || !supportSession) return;
    const abort=new AbortController();
    let timer:ReturnType<typeof setTimeout>;
    async function refresh(){
      try {
        const response=await fetch('/api/machine/corporate/validate',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({code:creditCode,balanceSessionId:supportSession}),signal:abort.signal});
        const result=await response.json();
        if(!abort.signal.aborted && response.ok && result.ok && Number.isSafeInteger(result.balanceCents) && result.balanceCents>=0){
          setFinalCreditBalance(result.balanceCents);
          return;
        }
      } catch { /* The Pi may still be transmitting the confirmed deliveries. */ }
      if(!abort.signal.aborted) timer=setTimeout(refresh,2000);
    }
    void refresh();
    return ()=>{abort.abort();clearTimeout(timer);};
  },[showCreditReceipt,supportSession,creditCode]);
  let balanceMessage: string | undefined;
  if (showCreditReceipt && appliedPromo?.creditBalanceCents !== undefined) {
    if (finalCreditBalance !== null) {
      balanceMessage = `Solde restant / Remaining credit · ${cartMoney.format(finalCreditBalance / 100)}`;
    } else if (paymentState === 'success_normal') {
      const purchased = cartPricing(cartSnapshotRef.current, appliedPromo);
      const estimate = (appliedPromo.creditBalanceCents - purchased.discountCents) / 100;
      balanceMessage = `Solde estimé / Estimated balance · ${cartMoney.format(estimate)}`;
    } else {
      balanceMessage = 'Vérification du solde du crédit… / Checking credit balance…';
    }
  }
  // True when the current vend is fully employer-subsidized (total = 0): no
  // Stripe Terminal payment is taken, we dispense directly.
  const [giftSession,setGiftSession]=useState("");
  const freeVendRef = useRef(false);

  // Load placeholder images dynamically
  useEffect(() => {
    fetch('/api/placeholder-images')
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) setPlaceholderImages(data);
      })
      .catch(() => {});
  }, []);

  // Retry any corporate redemptions that couldn't reach the Fleet Manager
  // (e.g. a network blip at vend time) — on mount and on an interval.
  useEffect(() => {
    void flushRedemptions().catch(() => console.error('La reprise des anciennes consommations reste à vérifier'));
    const interval = setInterval(() => {
      void flushRedemptions().catch(() => console.error('La reprise des anciennes consommations reste à vérifier'));
    }, REDEMPTION_FLUSH_INTERVAL_MS);
    return () => clearInterval(interval);
  }, []);

  const hasRelayItem = (items: CartItem[]) =>
    items.some((item) => item.useRelay);

  const resetPayment = useCallback(() => {
    setGiftSession("");
    checkoutGeneration.current++;
    purchaseIdRef.current = '';
    setNumberOpen(false);setEmployeeNumber('');
    startingRequest.current = '';
    startingPayment.current = false;
    setChooseMethod(false);setQrUrl('');qrRequest.current='';cancelRequested.current=false;
    setPaymentState('idle');
    setSupportSession(undefined);
    setPaymentError(null);
    setDoorStep(null);setShowReceipt(false);
    setDispensingItem('');
    setSettlementMessage('');setReaderRefund(undefined);
    setReceiptDismissed(false);setReportOpen(false);
    setAppliedPromo(null);setFinalCreditBalance(null);
    handledRef.current = false;
    cartSnapshotRef.current = [];
    freeVendRef.current = false;
  }, []);

  const handlePaymentFailed = useCallback(async () => {
    const generation = checkoutGeneration.current;
    if (freeVendRef.current) {setPaymentState('payment_ended');return;}
    try {
      const response = await fetch(`${getVendApiBase()}/stripe/reset`, {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionId:purchaseIdRef.current})});
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error('Règlement à vérifier');
    } catch {
      if (generation !== checkoutGeneration.current) return;
      setPaymentError('Paiement à vérifier avant un nouvel achat.');
      setPaymentState('vend_failed');
      return;
    }
    if (generation === checkoutGeneration.current) setPaymentState('payment_ended');
  }, []);

  const handlePaymentSuccess = useCallback(async () => {
    if (handledRef.current) return;
    handledRef.current = true;

    cartSnapshotRef.current = [...cartItems];
    const sessionId = purchaseIdRef.current;
    const free = freeVendRef.current;
    const generation = checkoutGeneration.current;
    const current = () => generation === checkoutGeneration.current;
    const base = getVendApiBase();

    setPaymentState('dispensing');

    let allDropsOk = true;
    let safeToOpenFridge = true;
    let vendError = '';

    const delivered: typeof cartItems = [];
    for (const item of cartItems.filter(item => !item.useRelay)) {
      let deliveredQuantity = 0;
      for (let q = 0; q < item.orderQuantity; q++) {
        if (!current()) { allDropsOk = false; safeToOpenFridge = false; break; }
        setDispensingItem(item.name);

        try {
          const vendPayload = {
            machineId: MACHINE_ID,
            productId: item.id,
            commandId: `${sessionId}:${item.id}:${q}`,
            sessionId,
            free,
            location: item.location,
          };

          const res = await fetch(`${base}/vend`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(vendPayload),
          });

          const result = await res.json();

          if (result.ok && result.dropDetected === true) {
            deliveredQuantity++;
          } else {
            allDropsOk = false;
            safeToOpenFridge = result.dropDetected === false && !result.uncertain && !result.notStarted;
            vendError = result.dropDetected === false
              ? `Produit non détecté : ${item.name}. ${free ? 'Aucun paiement effectué.' : 'Le paiement sera vérifié.'}`
              : `Erreur distributeur: ${item.name}`;
          }
        } catch (err) {
          allDropsOk = false;
          safeToOpenFridge = false;
          vendError = `Erreur de communication: ${item.name}`;
        }

        if (!allDropsOk) break;
      }
      if (deliveredQuantity) delivered.push({ ...item, orderQuantity: deliveredQuantity });
      if (!allDropsOk) break;
    }

    const fridgeItems = cartItems.filter(item => item.useRelay);
    if (current() && safeToOpenFridge && fridgeItems.length) {
      let failureStep: DoorStep = 'unknown';
      setReopenState(undefined);
      setDoorStep('preparing');
      try {
        const response = await fetch(`${base}/fridge/access`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId, paid: !free,
            items: fridgeItems.map(item => ({ productId: item.id, qty: item.orderQuantity })) }),
        });
        const started = await response.json();
        if (!response.ok || !started.ok) throw new Error(started.error || 'Ouverture indisponible');
        if (current()) setDoorStep(pendingDoorStep(started.phase));
        const deadline = Date.now() + fridgeAccessTimeoutMs;
        let complete = false;
        while (Date.now() < deadline) {
          await new Promise(resolve => setTimeout(resolve, 1000));
          const res = await fetch(`${base}/fridge/status`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId }) });
          const status = await res.json();
          if (res.ok && status.ok && status.pending) {
            if (current()) {
              setDoorStep(pendingDoorStep(status.phase));
              setReopenState(status.reopenState);
            }
            continue;
          }
          if (!res.ok || !status.ok || !status.accessCompleted) {
            if (status.doorOpened === false) failureStep = 'unopened';
            if (status.doorOpened === true) vendError = 'Le capteur a détecté l’ouverture du frigo. Vérifiez que la porte est bien refermée.';
            throw new Error(status.error || 'Accès au frigo à vérifier');
          }
          if (current()) setDoorStep(status.customerConfirmed === true ? 'customer_received' : 'closed');
          complete = true; break;
        }
        if (!complete) throw new Error('Fermeture non confirmée');
        delivered.push(...fridgeItems);
      } catch (err) {
        allDropsOk = false;
        if (current()) setDoorStep(failureStep);
        vendError = vendError || 'Retrait au frigo à vérifier. / Fridge pickup needs review.';
      }
    }

    // Confirmed delivery and employer usage are journaled by the agent.
    // Browser storage or a lost vend response cannot gate bank settlement.

    // A free vend has no Stripe Terminal session to capture/cancel.
    if (!free) {
      try {
        const settled = await settlePayment(base, sessionId, (message,refund) => { if (current()) {setSettlementMessage(message);setReaderRefund(refund);} });
        if (!current()) return;
        if (allDropsOk && settled.session.captured_amount > 0 && !testMode.active && !funded &&
            !settled.session.refund_requested && !settled.session.recovery_required) {
          setGiftSession(sessionId);
        }
        setReaderRefund(settled.session);
        setSettlementMessage(refundMessage(settled.session));
      } catch (err) {
        if (!current()) return;
        setSettlementMessage('');
        setPaymentError((fridgeItems.length && vendError ? vendError + ' ' : '') + 'Votre paiement doit être vérifié. / Your payment needs to be checked.');
        setPaymentState('vend_failed');
        return;
      }
    }

    if (!current()) return;
    if (allDropsOk) {
      onPurchase();
      setPaymentState('success_normal');
    } else {
      setPaymentError(vendError || (free?'Le produit gratuit n’a pas été distribué. Aucun paiement effectué.':'Le produit n’a pas été distribué. Le paiement sera vérifié.'));
      setPaymentState('vend_failed');
    }
  }, [onPurchase, cartItems, appliedPromo, subtotal, testMode.active, funded]);

  const cancelPayment = useCallback(async () => {
    if(cancelRequested.current)return;
    const generation = checkoutGeneration.current;
    cancelRequested.current=true;
    try {
      const base = getVendApiBase();
      const response = await fetch(`${base}/stripe/cancel`, { method: 'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionId:purchaseIdRef.current}) });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error || 'Annulation non confirmée');
    } catch (e) {
      if (generation !== checkoutGeneration.current) return;
      setPaymentError('Annulation non confirmée.');
      setPaymentState('vend_failed');
      return;
    }
    if (generation !== checkoutGeneration.current) return;
    setPaymentError('Paiement annulé');
    setPaymentState('denied');
  }, []);

  const startPayment = async (confirmedNumber?:string, method:'terminal'|'qr'='terminal') => {
    if (!cartItems.length || paymentState!=='idle' || (confirmedNumber && !needsNumber)) return;
    if (testMode.active) {setTestCart([...cartItems]);return;}
    if (smallBalance) {setChooseMethod(false);return;}
    const earlyFailure=(reason:'unrouted'|'funding'|'promo')=>{
      const id=crypto.randomUUID();setSupportSession('attempt-'+id);reportLocalAttempt(id,reason);
    };
    const unrouted = cartItems.find(item => !item.useRelay && !item.location?.trim());
    if (unrouted) {
      earlyFailure('unrouted');
      setPaymentError(`Emplacement à configurer pour ${unrouted.name}. Retirez cet article pour continuer.`);
      return;
    }
    if(funded&&funding?.available===false){earlyFailure('funding');setPaymentError('Prise en charge entreprise indisponible');return;}
    if(needsNumber&&!/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(confirmedNumber||'')){setNumberOpen(true);return;}
    if (startingPayment.current) return;
    startingPayment.current = true;
    const generation = ++checkoutGeneration.current;
    setChannel(method);setQrUrl('');setChooseMethod(false);cancelRequested.current=false;
    const requestId = crypto.randomUUID();
    setSupportSession('attempt-'+requestId);
    freeVendRef.current = total <= 0;
    setPaymentState('starting');
    setPaymentError(null);
    handledRef.current = false;
    purchaseIdRef.current = crypto.randomUUID();

    if (appliedPromo && !funded) {
      try {
        const response = await fetch(`${getVendApiBase()}/corporate/validate`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: appliedPromo.code, redeem: false, source:'checkout', attemptId:requestId, expectedValue:appliedPromo.discountValue, quantity: cartItems.reduce((sum, item) => sum + item.orderQuantity, 0) }),
        });
        const result = await response.json();
        if (generation !== checkoutGeneration.current) return;
        if (!response.ok || !result.valid || result.discountValue !== appliedPromo.discountValue) throw new Error(result.error || 'Le code a changé; veuillez le saisir à nouveau.');
      } catch (err) {
        if (generation !== checkoutGeneration.current) return;
        earlyFailure('promo');setPaymentError(err instanceof Error ? err.message : 'Code indisponible');
        setPaymentState('denied');
        return;
      }
    }

    // Fully subsidized vend (total = 0, e.g. 100% corporate code): no card
    // payment is possible/needed. Go straight to dispensing.
    if (total <= 0) {
      try {
        const response = await fetch(`${getVendApiBase()}/purchase/free`, {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
          checkoutRequestId:requestId,items:cartItems.map(item=>({productId:item.id,price:productSellingCents(item),qty:item.orderQuantity,useRelay:!!item.useRelay})),promoCode:funded?undefined:appliedPromo?.code,...(funded?{corporateFunded:true,employeeNumber:needsNumber?confirmedNumber:undefined}:{})
        })});
        const grant=await response.json();
        if (generation !== checkoutGeneration.current) return;
        if(typeof grant.traceSession==='string')setSupportSession(grant.traceSession);
        if(!response.ok || !grant.ok)throw new Error(grant.error || 'Autorisation refusée');
        purchaseIdRef.current=grant.sessionId;setSupportSession(grant.sessionId);
      } catch(error) {
        if (generation !== checkoutGeneration.current) return;
        const message=error instanceof Error?error.message:'Autorisation indisponible';
        setPaymentError(/commissioning|fleet.*approval/i.test(message)?'Cette machine est encore en configuration. Utilisez les essais sans matériel dans le menu Admin.':message);setPaymentState('denied');return;
      }
      freeVendRef.current = true;
      setPaymentState('approved');
      return;
    }
    freeVendRef.current = false;

    startingRequest.current = requestId;
    qrRequest.current=method==='qr'?requestId:'';
    const slowStart = setTimeout(() => {
      if (startingRequest.current === requestId) setPaymentState('checking_start');
    }, 4000);
    try {
      const items = cartItems.map((item) => ({
        productId: item.id,
        code: /^\d+$/.test(item.location) ? Number(item.location) : 0,
        location: item.location, useRelay: !!item.useRelay,
        name: item.name,
        price: productSellingCents(item),
        qty: item.orderQuantity,
        quantity: item.orderQuantity, // older agents/kiosks accept either spelling
      }));

      const base = getVendApiBase();
      const res = await fetch(`${base}/stripe/pay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items,
          ...(method==='qr'?{paymentChannel:'qr'}:{}),
          checkoutRequestId: requestId,
          machineId: MACHINE_ID,
          discountCents: discountCents > 0 ? discountCents : undefined,
          promoCode: appliedPromo?.code,
          promoId: appliedPromo?.promoId,
        }),
      });

      const data = await res.json();
      if (startingRequest.current !== requestId) {
        if (expiredStart.current === requestId) void cancelAbandonedStart(requestId);
        return;
      }
      if(typeof data.traceSession==='string')setSupportSession(data.traceSession);
      if (res.status === 503 && data.ok === false && data.error === 'Machine in maintenance') {
        startingRequest.current = '';
        setPaymentError('Mise à jour de la machine en cours. Aucun paiement lancé. Votre panier est conservé.');
        startingPayment.current=false;
        setPaymentState('idle');
        return;
      }
      if(data.session?.checkout_request_id===requestId && data.session.session_id)setSupportSession(data.session.session_id);
      if (data.readerUnavailable) {
        startingRequest.current = '';
        setPaymentError(data.error || 'Terminal occupé. Réessayez dans un instant.');
        startingPayment.current=false;
        setPaymentState('idle');
        return;
      }
      if (!res.ok || !data.ok || !data.session?.session_id) {
        if (data.startDeclined || (res.status >= 400 && res.status < 500)) {
          startingRequest.current = '';
          setPaymentError(data.error || 'Paiement refusé');
          setPaymentState('denied');
        } else {
          setPaymentState('checking_start');
        }
        return;
      }
      startingRequest.current = '';
      purchaseIdRef.current = data.session.session_id;
      setSupportSession(data.session.session_id);
      setReaderLocation(data.session.reader_location || '');
      setPaymentState('waiting');
    } catch {
      if (startingRequest.current === requestId) setPaymentState('checking_start');
    } finally {
      clearTimeout(slowStart);
    }
  };

  useEffect(() => {
    if (paymentState !== 'success_normal') return;
    // After manual dismissal, briefly show the pickup confirmation.
    if (!receiptDismissed || reportOpen) return;
    const timer = setTimeout(() => {
      onClearCart();
      resetPayment();
    }, SUCCESS_DISPLAY_MS);
    return () => clearTimeout(timer);
  }, [paymentState, onClearCart, resetPayment, receiptDismissed, reportOpen]);

  const closeErrorNotice = useCallback(() => {
    if (paymentState === 'vend_failed' || !freeVendRef.current) onClearCart();
    resetPayment();
  }, [paymentState, onClearCart, resetPayment]);

  function returnToCatalog() {
    if (startingRequest.current) {
      expiredStart.current = startingRequest.current;
      void cancelAbandonedStart(expiredStart.current);
    }
    if (paymentState === 'waiting' && purchaseIdRef.current && !cancelRequested.current) {
      // The agent only cancels this exact session and checks its bank outcome.
      void cancelPayment();
    }
    resetPayment();
    onClearCart();
  }

  useEffect(() => {
    if (paymentState !== 'checking_start') return;
    const requestId = startingRequest.current;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function verify() {
      try {
        const response = await fetch(`${getVendApiBase()}/stripe/status`, {
          cache: 'no-store', signal: AbortSignal.timeout(6000),
        });
        const status = await response.json();
        if (!active || startingRequest.current !== requestId) return;
        const session = status.session;
        if(response.ok && session?.checkout_request_id===requestId && session.session_id)setSupportSession(session.session_id);
        if (response.ok && session?.checkout_request_id === requestId && session.session_id &&
            !session.recovery_required && !session.settlement_complete && session.settlement_target == null &&
            ['waiting_payment', 'authorizing', 'payment_authorized'].includes(status.state)) {
          startingRequest.current = '';
          purchaseIdRef.current = session.session_id;
          setSupportSession(session.session_id);
          setReaderLocation(session.reader_location || '');
          setPaymentState('waiting');
          return;
        }
        if (response.ok && session?.checkout_request_id === requestId && session.session_id &&
            !session.recovery_required && ['denied', 'cancelled', 'timeout'].includes(session.payment_result)) {
          startingRequest.current = '';
          purchaseIdRef.current = session.session_id;
          setSupportSession(session.session_id);
          setPaymentError(confirmedCardBlock(session) ? contactMessage : 'Le terminal a confirmé la fin du paiement.');
          setPaymentState('denied');
          return;
        }
      } catch {
        // A missing response cannot authorize a second payment.
      }
      if (active) timer = setTimeout(verify, 2500);
    }
    void verify();
    return () => { active = false; clearTimeout(timer); };
  }, [paymentState]);

  useEffect(() => {
    if (paymentState !== 'waiting') return;

    let active = true;
    let polling = false;
    const pollInterval = setInterval(async () => {
      if (polling) return;
      polling = true;
      try {
        const response = await fetch(`${getVendApiBase()}/stripe/status`, {
          cache: 'no-store', signal: AbortSignal.timeout(6000),
        });
        const data = await response.json();
        const session = data.session;
        if (!active || !response.ok || !session || session.session_id !== purchaseIdRef.current) return;
        if(cancelRequested.current)return;
        if (confirmedCardBlock(session)) {
          setPaymentError(contactMessage);setPaymentState('denied');
        } else if (session.payment_channel==='terminal' && session.payment_result==='cancelled' && session.settlement_complete && !session.recovery_required && session.captured_amount===0) {
          setPaymentError(session.error || 'Paiement annulé / Payment cancelled');setPaymentState('denied');
        } else if(channel==='qr' && ['denied','cancelled','timeout'].includes(session.payment_result) && session.settlement_complete){
          setPaymentError(session.error || 'Ce code QR a expiré.');setPaymentState('denied');
        } else if (session.recovery_required || session.settlement_complete || session.settlement_target != null) {
          setPaymentError('Paiement à vérifier.');
          setPaymentState('vend_failed');
        } else if (['authorized', 'captured'].includes(session.payment_result)) {
          setPaymentState('approved');
        } else if (['denied', 'cancelled', 'timeout'].includes(session.payment_result) || data.state === 'error') {
          setPaymentError(session.error || 'Paiement refusé');
          setPaymentState(session.payment_result === 'timeout' ? 'timeout' : 'denied');
        } else if(channel==='qr' && !qrUrl && data.state==='waiting_payment'){
          const response=await fetch(`${getVendApiBase()}/stripe/qr-link`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionId:session.session_id,checkoutRequestId:qrRequest.current})});
          const link=await response.json();
          if(active && !cancelRequested.current && typeof link.url==='string' && link.url.startsWith('https://checkout.stripe.com/'))setQrUrl(link.url);
        }
      } catch {
        // Keep waiting for the status of this purchase.
      } finally {
        polling = false;
      }
    }, PAYMENT_POLL_INTERVAL_MS);

    return () => {
      active = false;

      clearInterval(pollInterval);
    };
  }, [paymentState,channel,qrUrl]);

  useEffect(() => {
    if (paymentState === 'approved') {
      handlePaymentSuccess();
    }
  }, [paymentState, handlePaymentSuccess]);

  useEffect(() => {
    if (!reportOpen && (paymentState === 'denied' || paymentState === 'timeout')) {
      const timer = setTimeout(() => {
        if (paymentState === 'timeout') setPaymentError('Délai expiré. / Payment timed out.');
        handlePaymentFailed();
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [paymentState, handlePaymentFailed, reportOpen]);

  const countdownPhase = paymentState === 'checking_start' ? 'starting'
    : ['denied','timeout','vend_failed','payment_ended'].includes(paymentState) ? 'result'
    : paymentState === 'dispensing' ? settlementMessage || doorStep || dispensingItem || 'dispensing'
    : paymentState;

  return (
    <>
      {(chooseMethod || numberOpen || paymentError || (paymentState !== 'idle' && paymentState !== 'success_normal')) &&
        <CatalogCountdown key={countdownPhase}
          floating onExpire={returnToCatalog}/>}
      {supportSession && <span hidden data-help-session={supportSession}/>}
      {chooseMethod && paymentState==='idle' && cartItems.length>0 && <div role="dialog" aria-modal="true" aria-labelledby="payment-method-title" className="fixed inset-0 z-50 grid place-items-center bg-slate-950/80 p-3">
        <div className="max-h-full w-full max-w-lg space-y-2 overflow-y-auto rounded-2xl bg-white p-4 text-slate-950 sm:p-6">
          <h2 id="payment-method-title" className="leading-tight">
            <span lang="fr" className="block text-2xl font-bold sm:text-3xl">Comment voulez-vous payer ?</span>
            <span lang="en" className="block text-lg text-slate-600">How would you like to pay?</span>
          </h2>
          <div className="flex items-baseline justify-between border-b border-slate-200 pb-2">
            <span>Solde à payer <span lang="en" className="text-slate-600">/ Amount due</span></span>
            <strong className="text-xl">{total.toFixed(2).replace('.',',')} $</strong>
          </div>
          {minimumNotice}
          <PaymentMethodButton icon={CreditCard} disabled={smallBalance||funding?.readerOnline===false}
            french={funding?.readerOnline===false?'Terminal hors ligne':'Carte ou sans contact au terminal'}
            english={funding?.readerOnline===false?'Card reader offline':'Insert or tap your card at the reader'}
            onClick={()=>startPayment(undefined,'terminal')} />
          {!funded && !appliedPromo && <PromoInput paymentOption machineId={MACHINE_ID} applied={null}
            onApply={value=>{setAppliedPromo(value);setChooseMethod(false);}} onRemove={()=>{}}/>}
          {funding?.onlineCheckout && <PaymentMethodButton icon={QrCode} disabled={amounts.totalCents<50}
            french={amounts.totalCents<50?'Code QR · minimum 0,50 $':'Payer sur mon téléphone · carte bancaire'}
            english={amounts.totalCents<50?'QR code · $0.50 minimum':'Pay on my phone · bank card'}
            onClick={()=>startPayment(undefined,'qr')} />}
          {funding?.corporateCodes&&!appliedPromo&&<PromoInput corporateOnly machineId={MACHINE_ID} applied={null} onApply={value=>{setAppliedPromo(value);setChooseMethod(false);}} onRemove={()=>{}}/>}
          <Button variant="ghost" className="h-auto min-h-11 w-full flex-wrap whitespace-normal" onClick={()=>setChooseMethod(false)}>
            <ArrowLeft aria-hidden="true" /> Retour au panier <span lang="en">/ Back to cart</span>
          </Button>
        </div>
      </div>}
      {testCart && <SimulatedCheckout items={testCart} onDone={()=>{setTestCart(null);onClearCart();resetPayment();}}/>}
      {(paymentState === 'starting' || paymentState === 'checking_start') && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80">
          <div className="flex flex-col items-center gap-6 text-white">
            <Loader2 className="h-24 w-24 animate-spin" />
            <p className="text-3xl font-bold">
              {paymentState === 'checking_start' ? (channel==='qr'?'Vérification auprès de Stripe…':'Vérification auprès du terminal…') : freeVendRef.current ? 'Vérification de la commande gratuite…' : 'Initialisation du paiement…'}
              <span lang="en" className="block text-center text-xl font-normal">{paymentState === 'checking_start' ? (channel==='qr'?'Checking with Stripe…':'Checking with the card reader…') : freeVendRef.current ? 'Checking your free order…' : 'Starting your payment…'}</span>
            </p>
            {paymentState === 'checking_start' && <p role="status" className="max-w-lg text-center text-xl">
              {channel==='qr'?'Gardez votre panier ouvert pendant la vérification.':'Suivez les instructions du lecteur.'} Si l’attente se prolonge, écrivez-nous avant de recommencer.
              <span lang="en" className="block">{channel==='qr'?'Keep your cart open while we check.':'Follow the instructions on the reader.'} If the wait continues, contact us before trying again.</span>
              <SupportContact session={supportSession}/>
            </p>}
          </div>
        </div>
      )}

      {paymentState==='waiting' && channel==='qr' && (
        <div role="dialog" aria-modal="true" aria-label="Paiement sur téléphone / Pay on your phone" className="fixed inset-0 z-50 grid place-items-center bg-slate-950 p-4 text-white">
          <div className="grid justify-items-center gap-4 text-center sm:grid-cols-2 sm:items-center sm:gap-7 sm:text-left">
            {qrUrl?<QRCodeSVG data-report-private="" value={qrUrl} size={384} level="M" marginSize={4}
              className="h-auto max-w-[min(90vw,45vh)] rounded-lg sm:max-w-[min(45vw,85vh)]" title="Code QR Stripe de votre panier / Stripe QR code for your cart"/>
              :<Loader2 aria-label="Préparation du code QR / Preparing QR code" className="h-16 w-16 animate-spin"/>}
            <div className="max-w-sm space-y-4">
              <h2 className="text-3xl font-bold">Scannez pour payer sur votre téléphone<span lang="en" className="block text-xl font-medium">Scan to pay on your phone</span></h2>
              <p className="text-xl">Après le paiement, suivez les instructions sur cet écran.</p>
              <p lang="en">After paying, follow the instructions on this screen.</p>
              <p className="text-2xl font-semibold">{total.toFixed(2).replace('.',',')} $</p>
              <Button size="lg" variant="secondary" onClick={cancelPayment}>Annuler / Cancel</Button>
            </div>
          </div>
        </div>
      )}
      {paymentState === 'waiting' && channel==='terminal' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80">
          <div className="flex max-h-full flex-col items-center gap-2 overflow-y-auto px-4 py-3 text-center text-white">
            <ReaderArrow aria-hidden="true" className="h-32 w-32 animate-pulse" />
            <p className="text-3xl font-bold">Présentez votre carte <span lang="en" className="block text-xl">Tap or insert your card</span></p>
            <p className="text-xl">{readerLocation ? `au lecteur de paiement sur ${readerLocation}` : 'au terminal de paiement'}<span lang="en" className="block">{readerEnglish}</span></p>
            {hasRelayItem(cartItems) && <p className="max-w-xl text-center text-xl">Après le paiement, revenez à la poignée du frigo du haut sur cette machine.<span lang="en" className="block">After paying, return to the upper fridge handle on this machine.</span></p>}
            <div className="mt-4 flex items-center gap-3">
              <Loader2 className="h-8 w-8 animate-spin" />
            </div>
            <p className="text-lg text-white/70">
              Total: ${total.toFixed(2)}
            </p>
            <button
              onClick={cancelPayment}
              className="mt-6 rounded-2xl border-2 border-red-500 bg-red-500/20 px-10 py-4 text-xl font-bold text-red-400 transition hover:bg-red-500/40 active:scale-95"
            >
              Annuler / Cancel
            </button>
          </div>
          <div className={`absolute top-8 ${readerIsOnLeft ? 'left-8' : 'right-8'}`}>
            <ReaderArrow aria-hidden="true" className="h-24 w-24 text-white animate-bounce" />
          </div>
        </div>
      )}

      {paymentState === 'dispensing' && (
        <div className={doorStep ? 'pickup-screen z-50' : 'fixed inset-0 z-50 flex items-center justify-center bg-black/80'}>
          <div className={doorStep ? 'pickup-screen-content' : 'flex max-h-full flex-col items-center gap-6 overflow-y-auto p-4 text-white'}>
            {settlementMessage && <SettlementNotice message={settlementMessage} refund={readerRefund} />}
            {doorStep && !settlementMessage ? (
              <FridgeDoorPrompt
                key={purchaseIdRef.current}
                phase={doorStep}
                reopenState={reopenState}
                sessionId={purchaseIdRef.current}
                showPaymentNotice={!freeVendRef.current && !testMode.active}
                items={cartSnapshotRef.current.filter(i => i.useRelay).map(i => ({
                  productId: i.id, name: i.name, qty: i.orderQuantity,
                }))}
              />
            ) : !settlementMessage && <Package className="h-24 w-24 animate-pulse text-blue-400" />}
            {!doorStep && !settlementMessage && <p className="text-3xl font-bold">Distribution en cours… / Dispensing…</p>}
            {!doorStep && !settlementMessage && dispensingItem && (
              <p role="status" className="px-6 text-center text-2xl font-semibold">{dispensingItem}</p>
            )}
            {!doorStep&&<Loader2 className="h-10 w-10 animate-spin text-blue-400 mt-4" />}
          </div>
        </div>
      )}

      {paymentState === 'success_normal' && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/90">
          <div className="flex flex-col items-center gap-6 text-white">
            <CheckCircle className="h-24 w-24 text-green-500" />
            <p className="text-4xl font-bold text-green-400">
              Transaction réussie ! / Payment successful!
            </p>
            {balanceMessage && <p role="status" className="text-2xl font-bold text-green-300">{balanceMessage}</p>}
            <p className="text-xl text-white/80">Merci pour votre achat / Thank you for your purchase</p>
          </div>
          {doorStep==='closed'||doorStep==='customer_received'?<FridgeDoorPrompt phase={doorStep}/>:<div className="mt-12 flex flex-col items-center gap-4 text-white">
            <p className="text-2xl font-semibold">Récupérez votre achat au bas de la machine / Collect your purchase at the bottom</p>
            <ArrowDown className="h-32 w-32 text-green-400 animate-bounce" />
          </div>}
          {!giftSession && (receiptDismissed || (doorStep && !showReceipt)) &&
            <CustomerHelp prominent session={supportSession} onOpenChange={setReportOpen}/>}
        </div>
      )}

      {paymentState === 'success_normal' && giftSession && (
        <CheckoutGift sessionId={giftSession} onDone={delivered=>{
          setGiftSession("");
          if(delivered)onPurchase();
        }}/>
      )}
      {paymentState === 'success_normal' && !giftSession && (!doorStep || showReceipt) && !receiptDismissed && (
          <ReceiptPrompt
            vendApiBase={getVendApiBase()}
            sessionId={purchaseIdRef.current}
            balanceMessage={balanceMessage}
            onDone={() => setReceiptDismissed(true)} onExpire={returnToCatalog}
          />
        )}

      {paymentState === 'vend_failed' && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/90">
          <div className="mx-auto flex min-h-full max-w-4xl flex-col items-center justify-center gap-3 p-4 text-center text-white">
            {doorStep ? <FridgeDoorPrompt phase={doorStep}/> : <XCircle className="h-24 w-24 text-orange-500" />}
            <p className="text-3xl font-bold text-orange-400">
              Distribution échouée / Delivery failed
            </p>
            {balanceMessage && <p role="status" className="text-xl font-bold text-green-300">{balanceMessage}</p>}
            {!settlementMessage && paymentError && (
              <p className="text-xl text-center text-orange-300 max-w-lg">
                {paymentError}
              </p>
            )}
            <div className="mt-4 rounded-2xl bg-green-900/40 px-8 py-4 border border-green-600">
              <p className="text-xl font-semibold text-green-400 text-center whitespace-pre-line">
                {settlementMessage || (freeVendRef.current?'Aucun paiement n’a été effectué.':'Le statut de votre paiement sera vérifié')}
              </p>
            </div>
            <SupportContact prominent onOpenChange={setReportOpen} session={supportSession}/>
            <Button variant="secondary" onClick={closeErrorNotice}>Fermer / Close</Button>
          </div>
        </div>
      )}

      {(paymentState === 'denied' || paymentState === 'timeout' || paymentState === 'payment_ended') && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/90">
          <div className="mx-auto flex min-h-full max-w-4xl flex-col items-center justify-center gap-3 p-4 text-center text-white">
            <XCircle className="h-24 w-24 text-red-500" />
            <p className="text-3xl font-bold text-red-500">
              {paymentError===contactMessage ? 'Carte bloquée par Shaka / Card blocked by Shaka' : paymentState === 'timeout'
                ? 'Délai expiré / Timed out'
                : 'Transaction échouée / Transaction failed'}
            </p>
            {paymentError && (
              paymentError===contactMessage ? <div className="max-w-2xl space-y-4 text-xl text-white" role="alert">
                <p>Cette carte est bloquée sur nos machines. Aucun montant n’a été débité. Pour en discuter, écrivez-nous.</p>
                <p lang="en">This card is blocked on our machines. You haven’t been charged. Please contact us.</p>
                <p className="break-all text-2xl font-semibold text-amber-200">info@shakadistribution.ca</p>
              </div> : <p className="text-lg text-red-300">{paymentError}</p>
            )}
            <p className="text-xl text-white/70">
              {freeVendRef.current && <span className="block">Aucun paiement n’a été effectué.</span>}
            </p>
            <SupportContact prominent onOpenChange={setReportOpen} session={supportSession}/>
            {paymentState === 'payment_ended' && <Button variant="secondary" onClick={closeErrorNotice}>Fermer / Close</Button>}
          </div>
        </div>
      )}

      {needsNumber&&numberOpen&&<div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/90 p-4" role="dialog" aria-modal="true" aria-label="Numéro d’employé" onKeyDown={event=>{
        if(event.key==='Escape')closeNumberPrompt();
        if(event.key==='Tab'){const fields=Array.from(event.currentTarget.querySelectorAll<HTMLElement>('input,button:not([disabled])'));const first=fields[0],last=fields.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}}
      }}><div className="w-full max-w-4xl space-y-4 rounded-2xl bg-slate-900 p-5 text-white"><h2 className="text-2xl font-semibold">Votre numéro d’employé / Your employee number</h2><p className="text-sm text-slate-300">Il servira uniquement à attribuer les articles à votre numéro pour le suivi de l’entreprise. / Your employer uses the number to track which items you received.</p><input autoFocus aria-label="Numéro d’employé" value={employeeNumber} maxLength={40} onChange={e=>setEmployeeNumber(e.target.value.toUpperCase())} className="w-full rounded-xl bg-slate-950 p-3 text-2xl"/><div className="[&_button]:min-w-0 [&_button]:h-11 [&_button]:text-lg"><VirtualKeyboard value={employeeNumber} onChange={value=>setEmployeeNumber(value.slice(0,40).toUpperCase())} uppercase/></div><div className="flex gap-3"><button type="button" onClick={closeNumberPrompt} className="flex-1 rounded-xl border border-white/20 p-3">Annuler / Cancel</button><button type="button" disabled={!/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(employeeNumber.trim())} onClick={()=>{closeNumberPrompt();return startPayment(employeeNumber.trim().toUpperCase());}} className="flex-1 rounded-xl bg-blue-600 p-3 disabled:opacity-50">Confirmer et prendre les articles / Confirm and collect</button></div></div></div>}
      <Card className="sticky top-6 flex h-[calc(100vh-3.5rem-3rem)] max-h-[calc(100vh-3.5rem-3rem)] flex-col">
        <CardHeader>
          <CardTitle>Votre commande / Your order</CardTitle>
          {funded&&<p className="text-sm text-muted-foreground">Gratuit pour vous · pris en charge à 100 % par {funding?.companyName||'votre entreprise'}</p>}
        </CardHeader>
        <CardContent className="flex-1 overflow-y-auto">
          {cartItems.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center text-muted-foreground">
              <p className="text-lg font-medium">Votre panier est vide</p>
              <p>Sélectionnez des produits pour commencer.</p>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {cartItems.map((item) => {
                const placeholder = placeholderImages.find(
                  (p) => p.id === item.imageId
                );
                return (
                  <div key={item.id} className="flex items-center gap-4">
                    <div className="relative h-16 w-16 flex-shrink-0 overflow-hidden rounded-md">
                      <ProductPhoto imageId={item.imageId} name={item.name} className="object-contain" sizes="64px" />
                    </div>
                    <div className="flex-1">
                      <p className="font-semibold">{item.name}</p>
                      <p className="text-sm text-muted-foreground">
                        {cartMoney.format(item.price)}{productDepositCents(item)>0&&<span> + {cartMoney.format(productDepositCents(item)/100)} consigne / deposit</span>}
                      </p>
                      <div className="mt-2 flex items-center gap-2">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6"
                          onClick={() =>
                            onUpdateQuantity(
                              item.id,
                              item.orderQuantity - 1
                            )
                          }
                          disabled={paymentState !== 'idle' || item.orderQuantity <= 1}
                        >
                          <MinusCircle className="h-4 w-4" />
                        </Button>
                        <span className="w-6 text-center font-bold">
                          {item.orderQuantity}
                        </span>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6"
                          onClick={() =>
                            onUpdateQuantity(
                              item.id,
                              item.orderQuantity + 1
                            )
                          }
                          disabled={paymentState !== 'idle' || item.orderQuantity >= item.quantity}
                        >
                          <PlusCircle className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      disabled={paymentState !== 'idle'} onClick={() => onRemoveItem(item.id)}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
        {cartItems.length > 0 && (
          <>
            <Separator />
            <CardFooter className="flex flex-col gap-3 p-4">
              {paymentState==='idle' && paymentError && <p role="alert" className="w-full text-sm text-destructive">{paymentError}<SupportContact session={supportSession}/></p>}
              {!funded&&<PromoInput
                machineId={MACHINE_ID}
                applied={appliedPromo}
                onApply={setAppliedPromo}
                onRemove={() => setAppliedPromo(null)}
                disabled={paymentState !== 'idle' || testMode.active}
              />}
              {funded&&<div className="w-full space-y-2 text-sm"><p>Valeur portée à la facture de l’entreprise : ${subtotal.toFixed(2)}</p>{funding?.available===false&&<p role="alert" className="text-amber-600">Prise en charge suspendue. Veuillez contacter votre responsable.<SupportContact session={supportSession}/></p>}{needsNumber?<p>Votre numéro d’employé sera demandé à la confirmation.</p>:<p>Prise suivie sans identification individuelle.</p>}</div>}
              {amounts.depositCents>0&&<div className="w-full space-y-1 text-sm"><div className="flex justify-between"><span>Articles / Items</span><span>{cartMoney.format(amounts.goodsSubtotalCents/100)}</span></div><div className="flex justify-between"><span>Consigne (non taxable)<small lang="en" className="block text-muted-foreground">Container deposit (non-taxable)</small></span><span>{cartMoney.format(amounts.depositCents/100)}</span></div></div>}
              {appliedPromo && !funded && (
                <div className="flex w-full flex-col gap-1 text-sm">
                  <div className="flex justify-between text-muted-foreground">
                    <span>Sous-total</span>
                    <span>{cartMoney.format(subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-green-600 font-medium">
                    <span data-report-private>{creditCode?'Crédit appliqué / Credit applied':appliedPromo.kind==='corporate'?'Prise en charge':'Rabais'} ({appliedPromo.code})</span>
                    <span>−{cartMoney.format(discount)}</span>
                  </div>
                  {appliedPromo.creditBalanceCents !== undefined && <div className="flex justify-between">
                    <span>Solde prévu après achat / Expected remaining credit</span>
                    <strong>{cartMoney.format((appliedPromo.creditBalanceCents-discountCents)/100)}</strong>
                  </div>}
                </div>
              )}
              <div className="flex w-full justify-between font-bold text-xl">
                <span>{funded?'À payer par vous':creditCode?'Reste à payer / Amount due':'Total'}</span>
                <span>{cartMoney.format(total)}</span>
              </div>
              {minimumNotice}
              <Button
                className="h-auto min-h-11 w-full whitespace-normal px-3 py-2"
                size="lg"
                onClick={()=>{if(!testMode.active&&!funded&&total>0&&(funding?.onlineCheckout||funding?.corporateCodes))setChooseMethod(true);else void startPayment();}}
                disabled={smallBalance||paymentState !== 'idle'||(funded&&funding?.available===false)}
              >
                {testMode.active?'Tester le panier / Test cart':funded?'Prendre les articles · pris en charge / Collect covered items':total<=0&&creditCode?'Utiliser mon crédit / Use my credit':total<=0?'Valider la commande gratuite / Confirm free order':'Passer au paiement / Checkout'}
              </Button>
              <Button variant="outline" onClick={onClearCart} disabled={paymentState !== 'idle'}>
                Vider le panier / Clear cart
              </Button>
            </CardFooter>
          </>
        )}
      </Card>
    </>
  );
}

export function CartPanel(props:CartPanelProps){
 const testMode=useTestMode(),busy=useRef(false);
 const onBusyChange=useCallback((value:boolean)=>{busy.current=value;},[]);
 const [config,setConfig]=useState<any>(null),[error,setError]=useState('');
 const hasItems=props.cartItems.length>0;
 const load=useCallback(async()=>{try{const response=await fetch('/api/machine/employee/config',{cache:'no-store'}),d=await response.json();if(!response.ok||!d.ok)throw Error(d.error||'Configuration indisponible');if(!busy.current){setConfig(d);setError('');}}catch(e){if(!busy.current)setError((e as Error).message);}},[]);
 useEffect(()=>{void load();const timer=setInterval(()=>{if(!busy.current)void load();},30000);return()=>clearInterval(timer);},[load,hasItems]);
 if(testMode.active)return <RetailCartPanel {...props}/>;
 if(!config||error)return <div className="rounded-xl border p-5"><p>{error||'Chargement de la machine…'}</p>{error&&<><SupportContact/><button className="mt-4 underline" onClick={()=>void load()}>Réessayer</button></>}</div>;
 return config.enabled?<EmployeeCartPanel {...props} config={config}/>:<RetailCartPanel {...props} funding={config.funding} onBusyChange={onBusyChange}/>;
}
