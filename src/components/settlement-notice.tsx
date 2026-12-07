import type {RefundDetails} from '@/lib/payment-settlement';
import {RefundReaderPrompt} from './refund-reader-prompt';
export function SettlementNotice({ message,refund }: { message: string;refund?:RefundDetails }) {
  if (refund?.is_interac && (refund.refund_amount||0)>0 && !refund.settlement_complete && !refund.refund_card_presented)
    return <RefundReaderPrompt amount={refund.refund_amount!} location={refund.reader_location}/>;
  const [french, english] = message.split('\n\n');
  return (
    <div role="status" className="max-w-3xl space-y-3 whitespace-pre-line text-center leading-snug">
      {english ? <>
        <p lang="fr" className="text-2xl font-semibold">{french}</p>
        <p lang="en" className="text-xl font-medium">{english}</p>
      </> : <p className="text-xl">{message}</p>}
    </div>
  );
}
