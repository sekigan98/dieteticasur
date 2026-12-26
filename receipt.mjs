import {discountLine,netSaleTotal} from './coupons.mjs';
import {orderSaleItems} from './order-edit.mjs';
import {paymentLabel} from './payments.mjs';
import {money,defaultSettings} from './catalog.mjs';
import {receiptReference,soldQuantity} from './sales.mjs';

/** @param {any} entry @param {any} [settings] */
export function receiptData(entry,settings=defaultSettings){
  if(entry.documentType==='order')return orderReceiptData(entry.order,settings);
  if(entry.kind==='income'&&entry.sourceType==='account'&&!entry.voided)return{title:'Recibo de cobro de fiado',heading:'RECIBO DE COBRO DE FIADO',subtitle:'No fiscal · acredita solamente este cobro',details:['Cobro de la cuenta '+entry.linkId+'. No es una venta nueva.'],filename:receiptReference(entry),reference:receiptReference(entry),date:entry.date.split('-').reverse().join('/'),customer:entry.customer||'Cliente',address:settings.address,hours:settings.hours,whatsapp:settings.whatsapp,totalCents:entry.amountCents,detailed:true,lines:[{name:entry.title,quantity:'1 cobro',price:money(entry.amountCents),totalCents:entry.amountCents}],payments:entry.payments.map(p=>({method:paymentLabel(p),amountCents:p.grossCents}))};
  if(entry.kind!=='sale'||entry.voided||entry.saleScope==='daily')throw new Error('El comprobante está disponible para ventas individuales activas.');
  const detailed=!!entry.items?.length;
  if(detailed&&netSaleTotal(entry.items,entry.discount)!==entry.amountCents)throw new Error('El detalle de la venta no coincide con el total.');
  const subtotal=entry.discount?.subtotalCents??entry.amountCents;
  const lines=detailed?entry.items.map(i=>({name:i.name,quantity:soldQuantity(i),price:i.manual?'Importe manual':`${money(i.priceCents)} / ${i.basis==='weight'?`${i.baseGrams} g`:'unidad'}`,totalCents:i.totalCents})):[{name:entry.title,quantity:'1 registro',price:money(subtotal),totalCents:subtotal}];
  if(entry.discount)lines.push({...discountLine(entry.discount),price:'Descuento'});
  return{title:'Comprobante de venta',heading:'COMPROBANTE DE VENTA',subtitle:'No fiscal · no registra una venta nueva',details:entry.credit?['FIADO · PENDIENTE DE COBRO. Este documento no acredita pago.']:entry.settlement?['Fiado saldado. Abonos anteriores: '+money(entry.settlement.priorCents)+'. Último cobro: '+money(entry.amountCents-entry.settlement.priorCents)+'.']:[],filename:receiptReference(entry),reference:receiptReference(entry),date:entry.date.split('-').reverse().join('/'),customer:entry.customer||'Cliente no indicado',address:settings.address,hours:settings.hours,whatsapp:settings.whatsapp,totalCents:entry.amountCents,detailed,
    lines,
    payments:entry.payments.map(p=>({method:paymentLabel(p),amountCents:p.grossCents}))};
}
export function orderReceiptData(order,settings=defaultSettings){
 if(order.status!=='pending')throw Error('Este pedido ya no está pendiente. Actualizá su estado y usá el comprobante de la venta si fue confirmado.');
 const items=orderSaleItems(order.quote),quote=order.quote;
 if(!items.length||netSaleTotal(items,quote.discount)!==quote.totalCents)throw Error('El detalle del pedido no coincide con el total.');
 const version=(order.revisionNumber||0)+1,delivery=quote.delivery;
 return {title:'Detalle de pedido',heading:'DETALLE DE PEDIDO',subtitle:'Pendiente de confirmación · no acredita pago',filename:order.reference+'-pedido-v'+version,reference:order.reference,date:new Date(order.updatedAt||order.createdAt).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'}),customer:quote.customer,address:settings.address,hours:settings.hours,whatsapp:settings.whatsapp,totalCents:quote.totalCents,detailed:true,payments:[],
  details:['Versión '+version+' · Pedido pendiente de confirmación. No acredita pago.',delivery?[delivery.name,delivery.address,delivery.details].filter(Boolean).join(' · '):'',quote.deliveryAddress?'Domicilio: '+quote.deliveryAddress:'',quote.phone?'Contacto: '+quote.phone:'',quote.payment?'Medio elegido: '+quote.payment:'',quote.paymentNote||'',quote.notes?'Aclaraciones: '+quote.notes:''].filter(Boolean),
  lines:items.map(i=>({name:i.name,quantity:soldQuantity(i),price:money(i.priceCents)+' / '+(i.basis==='weight'?i.baseGrams+' g':'unidad'),totalCents:i.totalCents})).concat(quote.discount?[{...discountLine(quote.discount),price:'Descuento'}]:[])};
}
/** Generación local: no publica datos ni comparte el PDF automáticamente. */
export async function buildReceiptPdf(entry,settings,logoBytes){
  const {PDFDocument,StandardFonts,rgb}=await import('pdf-lib');
  const data=receiptData(entry,settings),doc=await PDFDocument.create(),font=await doc.embedFont(StandardFonts.Helvetica),bold=await doc.embedFont(StandardFonts.HelveticaBold);
  doc.setTitle(`${data.title} ${data.reference} - Dietética Sur`);doc.setAuthor('Dietética Sur');doc.setSubject(data.subtitle);
  const logo=logoBytes?await doc.embedPng(logoBytes):null,navy=rgb(.07,.20,.25),green=rgb(.21,.35,.25),muted=rgb(.36,.40,.37),line=rgb(.85,.88,.82),cream=rgb(.95,.96,.92);
  const width=595.28,height=841.89,left=38,right=width-38,pages=[];let page,y;
  function printable(value){return Array.from(String(value??'').replace(/[\r\t\u0000-\u0008\u000b-\u001f]/g,' ')).map(c=>{if(c==='\n')return c;try{font.encodeText(c);return c;}catch{return '?';}}).join('');}
  function wrap(value,max,size=10,f=font){const out=[];for(const paragraph of printable(value).split('\n')){let row='';for(const word of paragraph.split(/\s+/)){if(!word)continue;if(f.widthOfTextAtSize(word,size)>max){if(row){out.push(row);row='';}let chunk='';for(const char of word){if(f.widthOfTextAtSize(chunk+char,size)>max){out.push(chunk);chunk='';}chunk+=char;}row=chunk;}else if(row&&f.widthOfTextAtSize(row+' '+word,size)>max){out.push(row);row=word;}else row+=(row?' ':'')+word;}out.push(row);}return out;}
  function text(value,x,top,size=10,f=font,color=navy){page.drawText(printable(value),{x,y:top,size,font:f,color});}
  function textRight(value,x,top,size=10,f=font,color=navy){const v=printable(value);text(v,x-f.widthOfTextAtSize(v,size),top,size,f,color);}
  function rule(top){page.drawLine({start:{x:left,y:top},end:{x:right,y:top},thickness:.7,color:line});}
  function tableHead(){page.drawRectangle({x:left,y:y-25,width:right-left,height:25,color:cream});text('Producto',left+8,y-16,9,bold);text('Cantidad',295,y-16,9,bold);textRight('Precio / base',449,y-16,9,bold);textRight('Importe',right-8,y-16,9,bold);y-=36;}
  function newPage(first=false){page=doc.addPage([width,height]);pages.push(page);y=height-45;if(logo)page.drawImage(logo,{x:left,y:y-88,...logo.scaleToFit(95,85)});text('Dietética Sur',145,y-5,20,bold);text(data.heading,145,y-27,10,bold,green);text('NO VÁLIDO COMO FACTURA',145,y-44,10,bold,green);let top=y-65;for(const row of wrap(data.address,370,9)){text(row,145,top,9,font,muted);top-=13;}if(first){for(const row of wrap(data.hours,370,8)){text(row,145,top,8,font,muted);top-=12;}}y=Math.min(top-17,height-150);rule(y);y-=23;text(`Referencia: ${data.reference}`,left,y,9,bold);textRight(`Fecha: ${data.date}`,right,y,9);y-=22;for(const row of wrap(`Cliente: ${data.customer}`,right-left,10)){text(row,left,y);y-=14;}if(!data.detailed){text('Venta sin detalle de productos.',left,y-3,9,font,muted);y-=20;}if(first)for(const detail of data.details||[])for(const row of wrap(detail,right-left,9)){text(row,left,y,9,font,muted);y-=13;}y-=12;tableHead();}
  newPage(true);
  for(const item of data.lines){const names=wrap(item.name,235,10),quantities=wrap(item.quantity,62,9),prices=wrap(item.price,95,8);const rowHeight=Math.max(names.length*14,quantities.length*13,prices.length*12,22)+15;if(y-rowHeight<120)newPage();names.forEach((row,i)=>text(row,left+8,y-i*14));quantities.forEach((row,i)=>text(row,295,y-i*13,9));prices.forEach((row,i)=>textRight(row,449,y-i*12,8,font,muted));textRight(money(item.totalCents),right-8,y,10,bold);y-=rowHeight;rule(y+14);}
  const paymentRows=data.payments.length,summaryHeight=90+paymentRows*18;
  if(y-summaryHeight<85)newPage();y-=19;text('TOTAL',left,y,13,bold,green);textRight(money(data.totalCents),right,y,19,bold,green);y-=31;
  for(const payment of data.payments){text(payment.method,left,y,10,font,muted);textRight(money(payment.amountCents),right,y,10);y-=18;}
  y-=12;text('Gracias por elegir Dietética Sur.',left,y,10,bold);y-=16;text('Documento de detalle comercial. No reemplaza un comprobante fiscal.',left,y,9,font,muted);
  pages.forEach((p,i)=>{page=p;rule(52);text('NO VÁLIDO COMO FACTURA',left,36,8,bold,muted);textRight(`${i+1} / ${pages.length}`,right,36,8,font,muted);});
  return doc.save();
}
