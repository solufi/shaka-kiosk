const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {loader}=require('./loader.cjs');
const {confirmedCardBlock,contactMessage}=loader(path.resolve(__dirname,'..'),{}).load('src/lib/card-block.ts');
test('contact notice only after a verified card block, never a regular decline, refund or uncertain cancellation',()=>{
 const blocked={payment_channel:'terminal',payment_result:'cancelled',card_blocked:true,settlement_complete:true,recovery_required:false,captured_amount:0};
 assert.equal(confirmedCardBlock(blocked),true);
 for(const changes of [{card_blocked:false},{card_blocked:undefined},{settlement_complete:false},{payment_channel:'qr'},{payment_result:'captured'},{recovery_required:true},{captured_amount:1}]){
   assert.equal(confirmedCardBlock({...blocked,...changes}),false);
 }
 assert.match(contactMessage,/Shaka a bloqué/);assert.match(contactMessage,/Shaka has blocked/);assert.match(contactMessage,/info@shakadistribution.ca/);
});
