export const contactMessage = "Shaka a bloqué cette carte pour les achats sur ses machines. Pour en discuter, écrivez-nous.\nShaka has blocked this card for purchases at its machines. Please contact us.\ninfo@shakadistribution.ca";
export function confirmedCardBlock(session?:{card_blocked?:boolean;recovery_required?:boolean;payment_result?:string;settlement_complete?:boolean;captured_amount?:number;payment_channel?:string}){
  return session?.card_blocked===true && session.payment_channel==="terminal" && session.recovery_required===false &&
    session.payment_result==="cancelled" && session.settlement_complete===true && session.captured_amount===0;
}
