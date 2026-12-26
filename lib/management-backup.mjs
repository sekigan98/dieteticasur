/** El respaldo conserva relaciones; nunca vuelve a recibir compras ni a descontar stock. */
export function restoreManagement(data,state){
 const result={};const invalid=()=>{throw Error('El respaldo tiene relaciones de compras, fiados o cajas incompletas.');};
 for(const [kind,max] of [['purchases',10000],['accounts',10000],['drawers',1500]]){
  const rows=data[kind]||[];if(!Array.isArray(rows)||rows.length>max||new Set(rows.map(r=>r?.id)).size!==rows.length)invalid();
  result[kind]=structuredClone(rows);
  for(const row of result[kind])if(!/^[a-zA-Z0-9_-]{1,80}$/.test(row?.id||'')||!String(row.date).startsWith(state.year+'-'))invalid();
 }
 for(const a of result.accounts){
  const sale=state.entries.find(e=>e.id===a.saleId);if(!sale?.credit||sale.amountCents!==a.totalCents||sale.customerId!==a.customerId||!['open','paid','void'].includes(a.status)||!Array.isArray(a.receipts))invalid();
  const seen=new Set();let collected=0;
  for(const r of a.receipts){if(seen.has(r.entryId)||!Number.isSafeInteger(r.amountCents)||r.amountCents<1||Number(r.date?.slice(0,4))!==(r.year||state.year))invalid();seen.add(r.entryId);collected+=r.amountCents;
   if(!r.year||r.year===state.year){const e=state.entries.find(e=>e.id===r.entryId);if(!e||e.sourceType!=='account'||e.linkId!==a.id||e.amountCents!==r.amountCents||e.voided)invalid();}
  }
  if(collected>a.totalCents||a.status==='paid'&&collected!==a.totalCents||a.status==='open'&&collected>=a.totalCents||a.status==='void'&&(!sale.voided||collected))invalid();
 }
 for(const p of result.purchases){if(!Array.isArray(p.lines)||!p.lines.length||p.lines.length>80||!Number.isSafeInteger(p.totalCents)||p.totalCents<=0||p.lines.reduce((s,l)=>s+l.totalCents,0)!==p.totalCents)invalid();for(const l of p.lines)if(!Number.isSafeInteger(l.quantity)||l.quantity<1||!['g','unit'].includes(l.unit)||!Number.isSafeInteger(l.totalCents)||l.totalCents<1)invalid();if(p.paidAt){const e=state.entries.find(e=>e.id===p.expenseId);if(e?.sourceType!=='purchase'||e.linkId!==p.id||e.amountCents!==p.totalCents||e.voided)invalid();}}
 for(const d of result.drawers){if(!Number.isSafeInteger(d.openingCents)||d.openingCents<0||!d.openedAt||d.closedAt&&(!Number.isSafeInteger(d.countedCents)||d.countedCents<0||!Number.isSafeInteger(d.expectedCents)||d.differenceCents!==d.countedCents-d.expectedCents))invalid();}
 if(result.drawers.filter(d=>!d.closedAt).length>1)invalid();
 for(const e of state.entries){if(e.credit&&!result.accounts.some(a=>a.saleId===e.id))invalid();if(e.sourceType==='purchase'&&!result.purchases.some(p=>p.expenseId===e.id))invalid();if(e.sourceType==='account'&&(!e.linkYear||e.linkYear===state.year)&&!result.accounts.some(a=>a.receipts.some(r=>r.entryId===e.id)))invalid();if(e.drawerId&&!result.drawers.some(d=>d.id===e.drawerId))invalid();}
 return result;
}
