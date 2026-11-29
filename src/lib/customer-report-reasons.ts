export const reportReasons = {
  fridge_open: ["La porte du frigo ne s’ouvre pas", "The fridge door won’t open"],
  fridge_close: ["La porte du frigo ne se ferme pas", "The fridge door won’t close"],
  no_item: ["J’ai payé, mais je n’ai pas reçu mon article", "I paid but didn’t receive my item"],
  payment: ["Je n’arrive pas à payer", "I can’t complete my payment"],
  charge: ["Le montant débité est incorrect", "I was charged the wrong amount"],
  product: ["J’ai reçu un article incorrect ou endommagé", "I received the wrong item or a damaged item"],
} as const;

export type ReportReason = keyof typeof reportReasons;
export function isReportReason(value: unknown): value is ReportReason {
  return typeof value === 'string' && Object.hasOwn(reportReasons, value);
}
export function isReportId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
}
