export const reportReasons = {
  fridge_open: ["La porte du frigo ne s’ouvre pas", "The fridge door won’t open"],
  fridge_close: ["La porte du frigo ne se ferme pas", "The fridge door won’t close"],
  no_item: ["J’ai payé, mais je n’ai pas reçu mon article", "I paid but didn’t receive my item"],
  payment: ["Je n’arrive pas à payer", "I can’t complete my payment"],
  charge: ["Le montant débité est incorrect", "I was charged the wrong amount"],
  product: ["J’ai reçu un article incorrect ou endommagé", "I received the wrong item or a damaged item"],
  other: ["Autre problème", "Other problem"],
} as const;

export type ReportReason = keyof typeof reportReasons;
export function isReportReason(value: unknown): value is ReportReason {
  return typeof value === 'string' && Object.hasOwn(reportReasons, value);
}
export function isReportId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
}

export type ReportContact = {channel:'sms'|'email'; value:string};

export function validReportContact(input:unknown): input is ReportContact {
  if(!input || typeof input!=='object' || Array.isArray(input))return false;
  const {channel,value}=input as ReportContact;
  if(typeof value!=='string' || value!==value.trim() || Object.keys(input).length!==2)return false;
  if(channel==='email') {
    if(value.length>254 || !/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(value))return false;
    const [local,domain]=value.split('@');
    return local.length<=64 && !local.startsWith('.') && !local.endsWith('.') && !local.includes('..')
      && domain.split('.').every(part=>part.length<=63 && !part.startsWith('-') && !part.endsWith('-'));
  }
  if(channel!=='sms' || value.length>40 || !/^\+?[0-9 ().-]+$/.test(value))return false;
  const digits=value.replace(/[ ().-]/g,'');
  return /^(?:\+?1)?[2-9]\d{9}$/.test(digits) || /^\+[2-9]\d{7,14}$/.test(digits);
}

export type ReportEvidence = {comment?: string; screenshot?: string; contact?: ReportContact; withoutContact?: true};
export function validReportEvidence(body: ReportEvidence): boolean {
  if(body.withoutContact!==undefined && (body.withoutContact!==true || body.contact!==undefined))return false;
  if(body.contact!==undefined && !validReportContact(body.contact))return false;
  const {comment, screenshot} = body;
  if (comment !== undefined && (typeof comment !== 'string' || comment.length > 1000)) return false;
  if (screenshot === undefined) return true;
  if (typeof screenshot !== 'string' || screenshot.length > 640000 || screenshot.length % 4 !== 0 ||
      !screenshot.startsWith('/9j/') || !/^[A-Za-z0-9+/]+={0,2}$/.test(screenshot)) return false;
  const bytes = Buffer.from(screenshot, 'base64');
  return bytes.length >= 4 && bytes.readUInt16BE(bytes.length - 2) === 0xffd9;
}
