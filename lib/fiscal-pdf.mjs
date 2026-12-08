import {fiscalQRData,invoiceLabel,receiverConditions} from './fiscal.mjs';
import {money} from './catalog.mjs';
/** Solo se genera una factura a partir de un registro autorizado guardado por el servidor. */
export async function buildFiscalPdf(invoice,logoBytes) {
  if(invoice.status!=='authorized'||!/^\d{14}$/.test(invoice.cae||''))throw new Error('La factura todavía no tiene autorización de ARCA.');
  const [{PDFDocument,StandardFonts,rgb},qr]=await Promise.all([import('pdf-lib'),import('qrcode')]);
  const QRCode=qr.default||qr,doc=await PDFDocument.create(),font=await doc.embedFont(StandardFonts.Helvetica),bold=await doc.embedFont(StandardFonts.HelveticaBold),logo=logoBytes?await doc.embedPng(logoBytes):null;
  const qrUrl='https://www.arca.gob.ar/fe/qr/?p='+encodeURIComponent(btoa(JSON.stringify(fiscalQRData(invoice)))),dataUrl=await QRCode.toDataURL(qrUrl,{width:210,margin:1,errorCorrectionLevel:'M'}),qrBytes=Uint8Array.from(atob(dataUrl.split(',')[1]),c=>c.charCodeAt(0)),qrImage=await doc.embedPng(qrBytes);
  const width=595.28,height=841.89,left=38,right=width-38,ink=rgb(.07,.20,.25),pages=[];let page,y;
  const safe=value=>Array.from(String(value??'').replace(/[\r\n\t\u0000-\u001f]/g,' ')).map(c=>{try{font.encodeText(c);return c;}catch{return '?';}}).join('');
  const draw=(value,x,top,size=10,f=font)=>page.drawText(safe(value),{x,y:top,size,font:f,color:ink});
  function wrap(value,max,size=10){const rows=[];let row='';for(const word of safe(value).split(/\s+/)){for(const chunk of word.match(/.{1,65}/g)||['']){if(row&&font.widthOfTextAtSize(row+' '+chunk,size)>max){rows.push(row);row='';}row+=(row?' ':'')+chunk;}}if(row)rows.push(row);return rows.length?rows:[''];}
  function block(value,x,max,size=10){for(const row of wrap(value,max,size)){draw(row,x,y,size);y-=size+4;}}
  function header(){page=doc.addPage([width,height]);pages.push(page);y=height-40;
    draw(invoice.environment==='production'?'ORIGINAL':'HOMOLOGACIÓN · SIN VALIDEZ FISCAL',left,y,10,bold);y-=28;
    if(logo)page.drawImage(logo,{x:left,y:y-57,...logo.scaleToFit(70,55)});
    draw('C',280,y-16,30,bold);draw('CÓDIGO 011',263,y-32,8,bold);draw('FACTURA',370,y,19,bold);draw(invoiceLabel(invoice),370,y-25,12,bold);draw('Fecha: '+invoice.date.split('-').reverse().join('/'),370,y-44,10);
    y-=80;block(invoice.issuer.name,left,510,12);block(invoice.issuer.address,left,510,10);block(`CUIT: ${invoice.issuer.cuit} · Responsable Monotributo`,left,510,10);block(`Ingresos Brutos: ${invoice.issuer.iibb} · Inicio de actividades: ${invoice.issuer.startedOn.split('-').reverse().join('/')}`,left,510,9);
    y-=8;block(`Receptor: ${invoice.buyer.name}`,left,510);block(`Domicilio: ${invoice.buyer.address}`,left,510);block(invoice.buyer.documentType===99?'A CONSUMIDOR FINAL':`${invoice.buyer.documentType===80?'CUIT':'DNI'}: ${invoice.buyer.document} · ${receiverConditions.find(c=>c.id===invoice.buyer.vatCondition)?.label||''}`,left,510,9);block('Condición de venta: Contado · Moneda: pesos argentinos',left,510,9);
    y-=12;draw('Descripción',left,y,10,bold);draw('Cantidad',370,y,10,bold);draw('Importe',475,y,10,bold);y-=22;
  }
  header();
  for(const line of invoice.lines){const rows=wrap(line.name,310,10),quantities=wrap(line.quantity,90,9),needed=Math.max(rows.length*14,quantities.length*13,25)+10;if(y-needed<165)header();rows.forEach((row,i)=>draw(row,left,y-i*14));quantities.forEach((row,i)=>draw(row,370,y-i*13,9));draw(money(line.totalCents),475,y,10,bold);y-=needed;}
  if(y<220)header();y-=14;draw('TOTAL',left,y,14,bold);draw(money(invoice.totalCents),430,y,16,bold);y-=28;
  for(const note of invoice.observations||[])block('Observación ARCA: '+note,left,510,8);
  pages.forEach((p,i)=>{page=p;page.drawImage(qrImage,{x:left,y:37,width:95,height:95});draw('CAE: '+invoice.cae,150,111,11,bold);const expiry=invoice.caeExpiresOn||'';draw('Vencimiento CAE: '+expiry.replace(/^(\d{4})(\d{2})(\d{2})$/,'$3/$2/$1'),150,91,10);draw(invoice.environment==='production'?'Comprobante autorizado por ARCA':'PRUEBA · NO VÁLIDO COMO FACTURA',150,71,9,bold);draw(`${i+1} / ${pages.length}`,right-30,27,8);});
  doc.setTitle(`Factura C ${invoiceLabel(invoice)}`);doc.setAuthor(invoice.issuer.name);return doc.save();
}
