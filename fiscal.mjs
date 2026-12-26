import {validDate,inventoryToday} from './inventory.mjs';
import {discountLine} from './coupons.mjs';
// ARCA, datos de comprobantes: verificado el 07/12/2026. Importe en centavos.
export const consumerFinalIdentificationThresholdCents=1000000000;
export const anonymousConsumerFinal=()=>({name:'A CONSUMIDOR FINAL',address:'NR',document:'0',documentType:99,vatCondition:5});
export const receiverConditions=[{id:5,label:'Consumidor final'},{id:6,label:'Monotributista'},{id:1,label:'Responsable inscripto'},{id:4,label:'IVA exento'}];
export function validCUIT(value) {
  const s=String(value);if(!/^\d{11}$/.test(s))return false;
  const sum=[5,4,3,2,7,6,5,4,3,2].reduce((n,m,i)=>n+m*Number(s[i]),0),raw=11-sum%11;
  return (raw===11?0:raw===10?9:raw)===Number(s[10]);
}
export function validateBuyer(input,{totalCents=0,identificationThresholdCents=consumerFinalIdentificationThresholdCents}={}) {
  const documentType=Number(input?.documentType),vatCondition=Number(input?.vatCondition),document=String(input?.document??'').replace(/[.\s-]/g,'');
  const name=String(input?.name||'').trim()||(vatCondition===5?'A CONSUMIDOR FINAL':''),address=String(input?.address||'').trim()||(vatCondition===5?'NR':'');
  if(!name||name.length>120||!address||address.length>200)throw new Error('Completá nombre o razón social y domicilio del receptor.');
  if(!receiverConditions.some(v=>v.id===vatCondition)||vatCondition!==5&&documentType!==80)throw new Error('Para esa condición de IVA se requiere CUIT.');
  if(documentType===99){
    if(vatCondition!==5||document!=='0')throw new Error('El consumidor final sin identificar debe usar documento 0.');
    if(totalCents>=identificationThresholdCents){const error=new Error('Por el importe de esta venta, ARCA requiere identificar al receptor. Completá DNI o CUIT para emitir la factura.');error.code='BUYER_DATA_REQUIRED';throw error;}
  }else if(![80,96].includes(documentType)||documentType===80&&!validCUIT(document)||documentType===96&&!/^\d{7,8}$/.test(document))throw new Error('Ingresá un CUIT válido o un DNI de 7 u 8 dígitos.');
  return {name,address,document,documentType,vatCondition};
}

export function buildFiscalDraft(entry,buyer,issuer,{date=inventoryToday()}={}) {
  if(entry?.credit)throw new Error('Saldá el fiado desde su sección antes de emitir una factura.');
  if(!entry||entry.kind!=='sale'||entry.voided||entry.saleScope==='daily'||entry.precision==='month')throw new Error('Solo se facturan ventas individuales activas con fecha exacta.');
  if(!Number.isSafeInteger(entry.amountCents)||entry.amountCents<=0)throw new Error('El total de la venta es inválido.');
  if(!validDate(date)||date!==inventoryToday())throw new Error('La emisión usa la fecha actual de Argentina.');
  const receiver=validateBuyer(buyer,{totalCents:entry.amountCents,identificationThresholdCents:issuer.identificationThresholdCents??consumerFinalIdentificationThresholdCents});
  const lines=entry.items?.length?entry.items.map(i=>({name:i.name,quantity:i.manual?'Importe manual':`${i.quantity} ${i.basis==='weight'?'g':'unidades'}`,totalCents:i.totalCents})):[{name:entry.title,quantity:'1',totalCents:entry.discount?.subtotalCents??entry.amountCents}];
  if(entry.discount)lines.push(discountLine(entry.discount));
  if(lines.reduce((n,l)=>n+l.totalCents,0)!==entry.amountCents)throw new Error('El detalle no coincide con el total bruto de la venta.');
  return {type:11,date,concept:1,totalCents:entry.amountCents,buyer:receiver,issuer:{cuit:issuer.cuit,pointOfSale:issuer.pointOfSale,name:issuer.name,address:issuer.address,iibb:issuer.iibb,startedOn:issuer.startedOn,vatCondition:'Responsable Monotributo'},saleId:entry.id,saleDate:entry.date,lines};
}
export function fiscalQRData(invoice) {
  return {ver:1,fecha:invoice.date,cuit:Number(invoice.issuer.cuit),ptoVta:invoice.issuer.pointOfSale,tipoCmp:11,nroCmp:invoice.number,importe:invoice.totalCents/100,moneda:'PES',ctz:1,...(invoice.buyer.documentType===99?{}:{tipoDocRec:invoice.buyer.documentType,nroDocRec:Number(invoice.buyer.document)}),tipoCodAut:'E',codAut:Number(invoice.cae)};
}
export const invoiceLabel=invoice=>`${String(invoice.issuer.pointOfSale).padStart(5,'0')}-${String(invoice.number).padStart(8,'0')}`;
