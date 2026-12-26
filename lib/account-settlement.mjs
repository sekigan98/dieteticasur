/** Copias de los pagos ya cobrados: las comisiones históricas no se recalculan. */
export function mergeAccountPayments(payments){
 const rows=new Map();
 for(const payment of payments){
  if(!payment||!/^[a-zA-Z0-9_-]{1,80}$/.test(payment.method||'')||!Number.isSafeInteger(payment.grossCents)||payment.grossCents<=0||!Number.isSafeInteger(payment.feeCents)||payment.feeCents<0||payment.feeCents>payment.grossCents)throw Error('El historial de pagos del fiado está incompleto. Actualizá los datos antes de cobrar.');
  const old=rows.get(payment.method)||{method:payment.method,methodName:payment.methodName||payment.method,grossCents:0,feeCents:0,rates:[]};old.grossCents+=payment.grossCents;old.feeCents+=payment.feeCents;rows.set(payment.method,old);
 }
 return [...rows.values()];
}
const total=rows=>rows.reduce((sum,p)=>sum+p.grossCents,0);
export function settlementFor(account,accountYear,currentPayments){
 const receipts=account.receipts.map(r=>({entryId:r.entryId,year:r.year||Number(r.date.slice(0,4)),date:r.date,amountCents:r.amountCents,payments:structuredClone(r.payments||[])}));
 return{accountId:account.id,accountYear,priorCents:receipts.reduce((sum,r)=>sum+r.amountCents,0),priorReceipts:receipts,currentPayments:structuredClone(currentPayments)};
}
export function validateSettlement(input,entry){
 if(!input||entry.kind!=='sale'||entry.credit||entry.sourceType!=='account-sale'||!/^[a-zA-Z0-9_-]{1,80}$/.test(input.accountId||'')||!Number.isInteger(input.accountYear)||input.accountYear<2020||input.accountYear>2100||!Array.isArray(input.priorReceipts)||input.priorReceipts.length>1500||!Array.isArray(input.currentPayments))throw Error('El cierre del fiado es inválido.');
 if(input.accountId!==entry.linkId||input.accountYear!==entry.linkYear)throw Error('La venta no coincide con el fiado que se cerró.');
 const current=mergeAccountPayments(input.currentPayments),seen=new Set();let prior=0;const priorPayments=[];
 for(const r of input.priorReceipts){
  if(!/^[a-zA-Z0-9_-]{1,80}$/.test(r.entryId||'')||seen.has(r.entryId)||r.entryId===entry.id||!Number.isInteger(r.year)||r.year<2020||r.year>2100||Number(String(r.date).slice(0,4))!==r.year||r.date>entry.date||!Array.isArray(r.payments))throw Error('El cierre del fiado tiene abonos repetidos o incompletos.');
  const payments=mergeAccountPayments(r.payments);if(total(payments)!==r.amountCents)throw Error('El importe del abono no coincide con su historial.');seen.add(r.entryId);prior+=r.amountCents;priorPayments.push(...payments);
 }
 if((!current.length&&input.migration!==true)||input.migration===true&&current.length>0||prior!==input.priorCents||prior+total(current)!==entry.amountCents)throw Error('El cierre del fiado no coincide con el saldo cobrado.');
 const merged=mergeAccountPayments([...priorPayments,...current]);
 if(merged.length!==entry.payments.length||merged.some(p=>!entry.payments.some(e=>e.method===p.method&&e.grossCents===p.grossCents&&e.feeCents===p.feeCents)))throw Error('Los pagos de la venta no coinciden con los abonos del fiado.');
 return structuredClone(input);
}
export const currentEntryPayments=entry=>entry.credit?[]:entry.settlement?.currentPayments||entry.payments||[];
export function withAccountDetails(state){
 return{...state,accounts:(state.accounts||[]).map(a=>{
  if(a.detail)return a;
  const legacy=state.entries.find(e=>e.id===a.saleId&&e.credit);
  return legacy?{...a,originSaleId:a.saleId,detail:structuredClone(legacy)}:a;
 })};
}
