import {today} from './shop.mjs';
export const receiverConditions=[{id:5,label:'Consumidor final'},{id:6,label:'Monotributista'},{id:1,label:'Responsable inscripto'},{id:4,label:'IVA exento'}];
export const vatRates=[{id:3,rate:0,label:'0%'},{id:4,rate:10.5,label:'10,5%'},{id:5,rate:21,label:'21%'},{id:6,rate:27,label:'27%'},{id:8,rate:5,label:'5%'},{id:9,rate:2.5,label:'2,5%'},{id:2,rate:0,label:'Exento'},{id:1,rate:0,label:'No gravado'}];
export const anonymousBuyer=()=>({name:'A CONSUMIDOR FINAL',address:'NR',documentType:99,document:'0',vatCondition:5});
const officialConsumerFinalLimitCents=1000000000;
export function consumerFinalLimitCents(){const value=Number(process.env.ARCA_CONSUMER_FINAL_LIMIT_PESOS||10000000)*100;if(!Number.isSafeInteger(value)||value<1)throw Error('Revisá el límite configurado para identificar al consumidor final.');return Math.min(value,officialConsumerFinalLimitCents);}
export function validCUIT(value){const s=String(value);if(!/^\d{11}$/.test(s))return false;const raw=11-[5,4,3,2,7,6,5,4,3,2].reduce((n,m,i)=>n+m*Number(s[i]),0)%11;return(raw===11?0:raw)===Number(s[10]);}
export function validateBuyer(input,totalCents,{extended=false}={}){
 const vatCondition=Number(input?.vatCondition),documentType=Number(input?.documentType),raw=String(input?.document||'').replace(/[.\s-]/g,'');
 const name=String(input?.name||'').trim()||(vatCondition===5?'A CONSUMIDOR FINAL':''),address=String(input?.address||'').trim()||(vatCondition===5?'NR':'');
 if(!receiverConditions.some(v=>v.id===vatCondition)||!name||name.length>120||!address||address.length>200
   ||/[\u0000-\u001F\u007F]/.test(name+address))throw Error('Completá la condición de IVA, razón social y domicilio del cliente.');
 if(vatCondition!==5&&documentType!==80)throw Error('Esa condición de IVA requiere CUIT.');
 if(documentType===99){
  if(vatCondition!==5||raw!=='0'||totalCents>=consumerFinalLimitCents())throw Error('Por el importe de la venta debés identificar al cliente con un documento válido.');
  return {name,address,documentType,document:'0',vatCondition};
 }
 const allowed=extended?[80,86,87,94,96]:[80,86,87,96];
 const valid=allowed.includes(documentType)&&(
  [80,86,87].includes(documentType)?validCUIT(raw):documentType===96?/^\d{7,8}$/.test(raw):/^\d{1,11}$/.test(raw)
 );
 if(!valid||!Number(raw))throw Error('Ingresá un número válido para el tipo de documento seleccionado.');
 return {name,address,documentType,document:String(Number(raw)),vatCondition};
}
export function fiscalAmounts(lines,vatStatus){
 const amounts={netCents:0,vatCents:0,exemptCents:0,untaxedCents:0},groups=new Map(),items=lines.map(i=>{const v=vatRates.find(v=>v.id===i.vatId);if(vatStatus!=='monotributo'&&!v)throw Error('La venta no tiene alícuotas de IVA registradas. Revisá los productos antes de registrar una venta nueva.');if(vatStatus==='monotributo'){amounts.netCents+=i.totalCents;return {...i,netCents:i.totalCents,vatCents:0};}if(v.id===1){amounts.untaxedCents+=i.totalCents;return{...i,netCents:i.totalCents,vatCents:0};}if(v.id===2){amounts.exemptCents+=i.totalCents;return{...i,netCents:i.totalCents,vatCents:0};}const netCents=Math.round(i.totalCents*10000/(10000+Math.round(v.rate*100))),vatCents=i.totalCents-netCents,g=groups.get(v.id)||{id:v.id,rate:v.rate,baseCents:0,amountCents:0};g.baseCents+=netCents;g.amountCents+=vatCents;groups.set(v.id,g);amounts.netCents+=netCents;amounts.vatCents+=vatCents;return{...i,netCents,vatCents};});
 if(vatStatus!=='monotributo'){amounts.netCents=0;amounts.vatCents=0;for(const group of groups.values()){const gross=group.baseCents+group.amountCents,denominator=10000+Math.round(group.rate*100),base=Math.round(gross*10000/denominator),lines=items.filter(i=>i.vatId===group.id).map(item=>{const exact=item.totalCents*10000/denominator;return{item,floor:Math.floor(exact),fraction:exact-Math.floor(exact)};}).sort((a,b)=>b.fraction-a.fraction);const extra=base-lines.reduce((n,l)=>n+l.floor,0);for(let index=0;index<lines.length;index++){const row=lines[index];row.item.netCents=row.floor+(index<extra?1:0);row.item.vatCents=row.item.totalCents-row.item.netCents;}group.baseCents=base;group.amountCents=gross-base;amounts.netCents+=base;amounts.vatCents+=group.amountCents;}}
 return {amounts,vat:[...groups.values()],items};
}
export function fiscalDraft(sale,buyer,issuer,kind='invoice',original=null,{extended=false,identificationTotal=sale.totalCents}={}){
 if(sale.status==='void'&&kind==='invoice')throw Error('No se factura una venta anulada.');
 if(!Number.isSafeInteger(sale.totalCents)||sale.totalCents<1||sale.totalCents>999999999999999)throw Error('El importe del comprobante está fuera de rango.');
 const receiver=validateBuyer(buyer,identificationTotal,{extended});
 const baseType=kind==='invoice'?(issuer.vatStatus==='monotributo'?11:[1,6].includes(receiver.vatCondition)?1:6):original?.type;
 if(![1,6,11].includes(baseType)||!['invoice','credit','debit'].includes(kind))throw Error('Revisá el tipo del comprobante original.');
 const type=baseType+(kind==='credit'?2:kind==='debit'?1:0);
 const {amounts,vat,items}=fiscalAmounts(sale.items,issuer.vatStatus);
 if(Object.values(amounts).reduce((a,b)=>a+b,0)!==sale.totalCents)throw Error('Los importes fiscales no coinciden con el total.');
 return{...(sale.status==='credit'?{condition:'Cuenta corriente'}:{}),...(sale.couponCode?{couponCode:sale.couponCode,couponDiscountCents:sale.couponDiscountCents,subtotalCents:sale.subtotalCents}:{}),date:today(),kind,type,totalCents:sale.totalCents,...amounts,vat,buyer:receiver,issuer:{cuit:issuer.cuit,pointOfSale:issuer.pointOfSale,name:issuer.name,address:issuer.address,iibb:issuer.iibb,startedOn:issuer.startedOn,vatStatus:issuer.vatStatus},items,branding:sale.branding,original:original?{type:original.type,number:original.number,pointOfSale:original.point_of_sale||original.pointOfSale,date:original.draft?.date||original.date}:null};
}
