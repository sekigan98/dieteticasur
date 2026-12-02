/** Medios estables y tasas en puntos básicos: 6 = 0,06%, 60 = 0,6%. */
export const legacyPaymentLabels={cash:'Efectivo',transfer:'Transferencia',cash_transfer:'Efectivo y transferencia (Excel)',qr:'QR (histórico)',debit:'Débito',credit:'Crédito'};
const charge=(id,label,bps)=>({id,label,bps});
export function legacyPaymentMethods(settings={}){return[
 {id:'cash',name:'Efectivo',active:true,calculation:'sequential',charges:[]},
 {id:'transfer',name:'Transferencia',active:true,calculation:'sequential',charges:[]},
 {id:'qr',name:'QR (histórico)',active:true,calculation:'sequential',charges:[charge('qr-fee','Comisión QR',settings.qrBps??null)]},
 {id:'debit',name:'Débito',active:true,calculation:'sequential',charges:[charge('debit-fee','Comisión débito',settings.debitBps??null)]},
 {id:'credit',name:'Crédito',active:true,calculation:'sequential',charges:[charge('payway','Primer descuento',settings.creditFirstBps??null),charge('tax','Segundo descuento',settings.creditSecondBps??null)]},
 {id:'cash_transfer',name:'Efectivo y transferencia (Excel)',active:true,calculation:'sequential',charges:[]}
];}
export function standardPaymentMethods(settings={}){const legacy=legacyPaymentMethods(settings);return[
 {...legacy[0]}, {...legacy[1]},
 {id:'qr_dni',name:'QR DNI',active:true,calculation:'sequential',charges:[charge('fee','Comisión',6)]},
 {id:'debit',name:'Débito',active:true,calculation:'sequential',charges:[charge('fee','Comisión',6)]},
 {id:'qr_posnet',name:'QR Posnet',active:true,calculation:'sequential',charges:[charge('fee','Comisión',97)]},
 {id:'credit',name:'Crédito (Payway)',active:true,calculation:'sequential',charges:[charge('payway','Payway',762),charge('tax','Impuestos',6)]},
 {...legacy.find(m=>m.id==='qr'),active:false}, {...legacy.find(m=>m.id==='cash_transfer'),active:false}
];}
export function paymentMethods(settings){return settings.paymentMethods===undefined?legacyPaymentMethods(settings):settings.paymentMethods;}
export function upgradePaymentSettings(settings){return settings.paymentMethods===undefined?{...settings,paymentMethods:standardPaymentMethods(settings)}:settings;}
export function paymentLabel(payment,settings){return payment.methodName||legacyPaymentLabels[payment.method]||settings&&paymentMethods(settings).find(m=>m.id===payment.method)?.name||`Medio histórico (${payment.method})`;}
export function validatePaymentMethods(input){
 if(!Array.isArray(input)||input.length>24)throw new Error('Podés configurar hasta 24 medios de pago.');
 const ids=new Set(),names=new Set();return input.map(m=>{
  if(!m||typeof m!=='object')throw new Error('Medio de pago inválido.');
  const id=String(m.id||''),name=String(m.name||'').trim(),nameKey=name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  if(!/^[a-zA-Z0-9_-]{1,80}$/.test(id)||ids.has(id)||!name||name.length>80||names.has(nameKey))throw new Error('Cada medio necesita un nombre y un identificador únicos.');ids.add(id);names.add(nameKey);
  if(!['sequential','additive'].includes(m.calculation)||!Array.isArray(m.charges)||m.charges.length>5)throw new Error(`Revisá los descuentos de ${name}.`);
  const chargeIds=new Set();const charges=m.charges.map(c=>{const cid=String(c?.id||''),label=String(c?.label||'').trim(),bps=c?.bps;if(!/^[a-zA-Z0-9_-]{1,80}$/.test(cid)||chargeIds.has(cid)||!label||label.length>80||bps!==null&&(!Number.isInteger(bps)||bps<0||bps>10000))throw new Error(`Revisá los conceptos y porcentajes de ${name}.`);chargeIds.add(cid);return{id:cid,label,bps};});
  if(m.calculation==='additive'&&charges.every(c=>c.bps!==null)&&charges.reduce((s,c)=>s+c.bps,0)>10000)throw new Error(`Los descuentos de ${name} suman más de 100%.`);
  return{id,name,active:m.active!==false,calculation:m.calculation,charges};
 });
}
export function calculateCommission(gross,method){
 if(!Number.isSafeInteger(gross)||gross<0||gross>10000000000)throw new Error('Importe fuera de rango.');
 const rates=method.charges.map(c=>c.bps);if(rates.some(n=>!Number.isInteger(n)||n<0||n>10000))throw new Error(`Completá las comisiones de ${method.name} antes de registrar esa venta.`);
 let denominator=10000n,numerator;
 if(method.calculation==='additive'){const sum=rates.reduce((s,n)=>s+n,0);if(sum>10000)throw new Error('Los descuentos superan el 100%.');numerator=BigInt(gross)*BigInt(sum);}
 else{denominator=10000n**BigInt(rates.length);const remaining=rates.reduce((s,n)=>s*BigInt(10000-n),1n);numerator=BigInt(gross)*(denominator-remaining);}
 const feeCents=Number((numerator+denominator/2n)/denominator);
 return{feeCents,rates,methodName:method.name,charges:method.charges.map(c=>({...c})),calculation:method.calculation};
}
export function feeForPayment(gross,id,settings){const method=paymentMethods(settings).find(m=>m.id===id);if(!method||!method.active)throw new Error('Elegí un medio de pago activo y configurado.');return calculateCommission(gross,method);}
