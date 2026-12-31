function hasAmount(value) {
  if(typeof value==='number')return Number.isFinite(value)&&value!==0;
  const text=String(value??'').trim();
  // Preserve an amount still being typed; formatting errors are resolved on save.
  return !!text&&!/^[\s0.,$+-]*$/.test(text);
}

export function saleDraftKind(draft) {
  if(!draft?.entry||draft.entry.kind!=='sale')return 'empty';
  if(Array.isArray(draft.entry.items)&&draft.entry.items.some(item=>item&&String(item.productId||item.id||'').trim()))return 'products';
  const amount=Object.hasOwn(draft,'amount')?draft.amount:draft.entry.amountCents;
  const payments=draft.payments===undefined?draft.entry.payments?.map(payment=>payment.grossCents):Object.values(draft.payments||{});
  if(hasAmount(amount)||(payments||[]).some(hasAmount))return 'amount';
  // A request already sent must remain recoverable even if the editor looks empty.
  if(draft.operationId||draft.operationPayload)return 'pending';
  return 'empty';
}

export const hasSaleDraftContent=draft=>saleDraftKind(draft)!=='empty';

export function saleDraftLabel(draft) {
  const kind=saleDraftKind(draft);
  if(kind==='products'){
    const count=draft.entry.items.length;
    return `${count} ${count===1?'producto':'productos'}`;
  }
  return kind==='amount'?'Venta por importe':kind==='pending'?'Confirmación por revisar':'Venta vacía';
}
