/** Fechas comerciales del local, independientes del huso horario del servidor. */
export function inventoryToday(now=new Date()) {
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Buenos_Aires',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(p=>[p.type,p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
export function validDate(value) {
  return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T12:00:00Z'))&&new Date(value+'T12:00:00Z').toISOString().slice(0,10)===value;
}
export function validateCustomFields(input=[]) {
  if(!Array.isArray(input)||input.length>30)throw new Error('Se admiten hasta 30 campos personalizados.');
  const ids=new Set();
  return input.map(field=>{
    const id=String(field?.id||''),label=String(field?.label||'').trim(),type=field?.type||'text',value=String(field?.value??'').trim();
    if(!/^[a-zA-Z0-9_-]{1,80}$/.test(id)||ids.has(id)||!label||label.length>60||value.length>300||!['text','date','number'].includes(type))throw new Error('Revisá el nombre, tipo y valor de los campos personalizados.');
    if(type==='date'&&value&&!validDate(value))throw new Error(`Fecha inválida en ${label}.`);
    if(type==='number'&&value&&(!/^-?\d+(\.\d+)?$/.test(value)||!Number.isFinite(Number(value))))throw new Error(`Número inválido en ${label}.`);
    ids.add(id);return {id,label,type,value};
  });
}
export function validateInventory(product) {
  const lotTracking=product.lotTracking===true,customFields=validateCustomFields(product.customFields);
  if(!lotTracking)return {lotTracking:false,customFields,lots:[]};
  if(!product.stockMode||product.stockMode==='off')throw new Error('Activá el control de stock para registrar lotes.');
  if(!Array.isArray(product.lots)||!product.lots.length||product.lots.length>300)throw new Error('Agregá entre 1 y 300 lotes por producto.');
  const ids=new Set();
  const lots=product.lots.map(lot=>{
    const id=String(lot?.id||''),code=String(lot?.code||'').trim(),variantId=String(lot?.variantId||''),expiresOn=String(lot?.expiresOn||''),receivedOn=String(lot?.receivedOn||''),quantity=lot?.quantity;
    if(!/^[a-zA-Z0-9_-]{1,80}$/.test(id)||ids.has(id)||!code||code.length>80)throw new Error('Cada lote necesita un código y un identificador único.');
    if(!Number.isSafeInteger(quantity)||quantity<0||quantity>1000000000)throw new Error('La cantidad del lote debe ser un entero no negativo (gramos o unidades de stock).');
    if(expiresOn&&!validDate(expiresOn)||receivedOn&&!validDate(receivedOn))throw new Error('Revisá las fechas del lote.');
    if(expiresOn&&receivedOn&&receivedOn>expiresOn)throw new Error('El ingreso del lote no puede ser posterior a su vencimiento.');
    if(product.stockMode==='separate'?!product.variants?.some(v=>v.id===variantId):variantId!=='')throw new Error('Revisá la presentación a la que pertenece el lote.');
    ids.add(id);return {id,code,variantId,quantity,expiresOn,receivedOn,customFields:validateCustomFields(lot.customFields)};
  });
  const pools=product.stockMode==='separate'?(product.variants||[]).map(v=>({id:v.id,quantity:v.stockQuantity||0})):[{id:'',quantity:product.stockQuantity||0}];
  for(const pool of pools)if(lots.filter(l=>l.variantId===pool.id).reduce((n,l)=>n+l.quantity,0)!==pool.quantity)throw new Error('El stock debe coincidir con la suma de sus lotes. Revisá las cantidades.');
  return {lotTracking,customFields,lots};
}
export const sellableLotQuantity=(lots,date=inventoryToday())=>(lots||[]).filter(l=>!l.expiresOn||l.expiresOn>=date).reduce((n,l)=>n+l.quantity,0);
export const fefoOrder=(a,b)=>(a.expiresOn||'9999').localeCompare(b.expiresOn||'9999')||(a.receivedOn||'9999').localeCompare(b.receivedOn||'9999')||a.id.localeCompare(b.id);
export function expiryRows(products,{today=inventoryToday(),warningDays=30,includeEmpty=false}={}) {
  const rows=[];
  for(const product of products)if(product.lotTracking)for(const lot of product.lots||[]){
    if(!includeEmpty&&lot.quantity<=0)continue;
    const days=lot.expiresOn?Math.round((Date.parse(lot.expiresOn+'T12:00:00Z')-Date.parse(today+'T12:00:00Z'))/86400000):null;
    const variant=product.variants?.find(v=>v.id===lot.variantId);
    rows.push({...lot,productId:product.id,productName:product.name,variantName:variant?.name||'',unit:product.stockMode==='separate'?(variant?.basis==='weight'?'g':'unit'):(product.stockUnit||'unit'),days,status:days===null?'undated':days<0?'expired':days<=warningDays?'soon':'ok'});
  }
  for(const p of products)if(!p.lotTracking&&p.expiresOn&&p.active!==false){const quantity=p.stockMode==='separate'?(p.variants||[]).reduce((n,v)=>n+(v.stockQuantity||0),0):p.stockQuantity||0;if(!includeEmpty&&quantity<=0)continue;const days=Math.round((Date.parse(p.expiresOn+'T12:00:00Z')-Date.parse(today+'T12:00:00Z'))/86400000);rows.push({id:'manual-'+p.id,productId:p.id,productName:p.name,variantName:'Fecha general',code:'Producto',kind:'product',quantity,expiresOn:p.expiresOn,receivedOn:'',unit:p.stockUnit||(p.basis==='weight'?'g':'unit'),days,status:days<0?'expired':days<=warningDays?'soon':'ok'});}
  return rows.sort(fefoOrder);
}
/** Los campos de gestión y lotes pertenecen exclusivamente al equipo. */
export function publicProducts(products) {
  return products.map(value=>{const product={...value};delete product.lots;delete product.customFields;delete product.barcode;delete product.expiresOn;if(product.variants)product.variants=product.variants.map(value=>{const v={...value};delete v.barcode;return v;});return product;});
}
