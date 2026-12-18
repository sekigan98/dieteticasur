import {audit} from './vault.mjs';
import {requireAccess} from './access.mjs';
import {historySearch,historyMatch,saleSearchText} from './history-search.mjs';
import {calculateAmountSale} from './amount-sales.mjs';
import {dateBounds} from '../date-ranges.mjs';
import {quoteDiscounts,reserveDiscounts,useDiscounts,discountSummary} from './discounts.mjs';
import {discountCode} from '../discounts.mjs';
import {productCost} from '../costs.mjs';
import {attachDrawer} from './drawers.mjs';
import {paymentParts,paymentLabel} from '../payments.mjs';
import {activeReservations,withReservations,clearReservationFields} from './reservations.mjs';
import {randomUUID} from 'node:crypto';
import {available,lineTotal,today} from '../shop.mjs';
import {fail,uuid,validDate} from './validation.mjs';
import {hash} from './security.mjs';
import {sharedBusinessTools} from './business-profile.mjs';
import {paymentMethods} from '../order-settings.mjs';
export function calculateSale(shop,input,{quotedItems,priced,reservations=[],vatStatus,additionalItems=[],onAccount=false}={}){
 if(input.amountSale!==undefined)return calculateAmountSale(shop,input,vatStatus);
 if(!Array.isArray(input.items)||input.items.length+additionalItems.length<1||input.items.length+additionalItems.length>100)fail('Agregá entre 1 y 100 productos a la venta.');
 const catalog=withReservations(shop,reservations),seen=new Set(),effects=[],date=today();
 function consume(p,quantity,sourceProductId){const stock=available(p,date);if(stock!==null&&quantity>stock)fail('Stock insuficiente de '+p.name+'.');const allocations=[];if(p.lotTracking){let remaining=quantity;for(const lot of [...p.lots].filter(l=>!l.expiresOn||l.expiresOn>=date).sort((a,b)=>(a.expiresOn||'9999').localeCompare(b.expiresOn||'9999'))){const take=Math.min(remaining,Math.max(0,lot.quantity-(p.reservedLots?.find(r=>r.id===lot.id)?.quantity||0)));if(take){lot.quantity-=take;remaining-=take;allocations.push({id:lot.id,quantity:take});}if(!remaining)break;}if(remaining)fail('Revisá el stock de los lotes de '+p.name+'.');}if(p.stock!==null){p.stock-=quantity;effects.push({...(sourceProductId!==p.id?{sourceProductId}:{}),productId:p.id,quantity,lots:allocations});}}
 const items=input.items.map(line=>{
  if(!uuid(line.productId)||seen.has(line.productId))fail('Hay productos repetidos o inválidos.');seen.add(line.productId);
  const p=catalog.products.find(p=>p.id===line.productId),quantity=line.quantity;
  if(!p?.active)fail('Un producto ya no está disponible.');if(line.barcode!==undefined&&(typeof line.barcode!=='string'||!line.barcode||line.barcode!==p.barcode))fail('El código de barras cambió mientras preparabas la venta. Actualizá el catálogo y volvé a agregar ese producto.',409);
  if(!Number.isSafeInteger(quantity)||quantity<1||quantity>(p.basis==='weight'?100000:10000))fail('La cantidad no es válida.');
  consume(p,quantity,p.id);
  for(const ingredient of p.costRecipe?.ingredients||[]){if(!ingredient.productId)continue;const item=catalog.products.find(x=>x.id===ingredient.productId);if(!item?.active||item.stock===null)fail('Revisá el insumo «'+ingredient.name+'» de '+p.name+'.');const consumeQuantity=Math.ceil(ingredient.stockQuantity*quantity/(p.basis==='weight'?p.baseGrams:1)/p.costRecipe.yield);if(!Number.isSafeInteger(consumeQuantity)||consumeQuantity<1)fail('Revisá las cantidades de la receta de '+p.name+'.');consume(item,consumeQuantity,p.id);}
  const quote=quotedItems?.find(q=>q.productId===p.id);if(quotedItems&&(!quote||quote.quantity!==quantity||quote.basis!==p.basis||quote.baseGrams!==p.baseGrams))fail('El producto cambió desde que se recibió el pedido. Revisalo antes de confirmar.',409);
  const priceLine=priced?.items.find(i=>i.productId===p.id);if(priced&&(!priceLine||priceLine.quantity!==quantity))fail('No se pudo comprobar el descuento del producto.',409);const priceCents=priceLine?.priceCents??quote?.priceCents??p.priceCents,totalCents=priceLine?.totalCents??lineTotal({...p,priceCents},quantity);if(!Number.isSafeInteger(totalCents)||totalCents<1||totalCents>10000000000)fail('El total del producto está fuera de rango.');
  const cost=productCost(p);return{...(priceLine?{...(priceLine.promotion?{promotion:priceLine.promotion,originalPriceCents:priceLine.originalPriceCents}:{}),...(priceLine.couponDiscountCents?{subtotalCents:priceLine.subtotalCents,couponDiscountCents:priceLine.couponDiscountCents}:{})}:{}),costTotalCents:cost===null?null:Math.round(cost*quantity/(p.basis==='weight'?p.baseGrams:1)),barcode:p.barcode||'',productId:p.id,name:quote?.name??p.name,quantity,basis:p.basis,baseGrams:p.baseGrams,priceCents,totalCents,vatId:p.vatId??null};
 });
 items.push(...additionalItems);
 const totalCents=items.reduce((sum,line)=>sum+line.totalCents,0);if(totalCents>10000000000)fail('El total de la venta está fuera de rango.');
 for(const key of ['customer','notes'])if(typeof input[key]!=='string'||input[key].length>(key==='notes'?500:120))fail('Revisá el cliente y las notas.');
 if(input.expectedTotalCents!==undefined&&(!Number.isSafeInteger(input.expectedTotalCents)||input.expectedTotalCents!==totalCents))fail('Los precios cambiaron desde que preparaste la venta. Actualizá precios y existencias y revisá el total antes de confirmar.',409);
 let payments=[];if(!onAccount){try{payments=paymentParts(input,totalCents,paymentMethods(shop));}catch(e){fail(e.message);}}
 const sale={id:randomUUID(),createdAt:new Date().toISOString(),date,totalCents,items,payments,payment:onAccount?'Cuenta corriente':paymentLabel(payments),customer:input.customer.trim(),notes:input.notes.trim(),status:onAccount?'credit':'paid',...(!input.items.length?{mode:'amount'}:{}),...(priced?discountSummary(priced):{}),branding:{name:shop.name,logo:shop.logo,address:shop.address,accent:shop.accent},stockEffects:effects};
 return{catalog:clearReservationFields(catalog),sale};
}
export async function recordSale(db,storeId,input,user){
 if(!uuid(input.requestId))fail('Falta el identificador de la venta.');
 const fingerprint=hash(JSON.stringify({...(discountCode(input.couponCode)?{couponCode:discountCode(input.couponCode)}:{}),...(input.amountSale===undefined?{}:{amountSale:input.amountSale}),items:input.items,payment:input.payment,...(input.payments===undefined?{}:{payments:input.payments}),customer:input.customer,notes:input.notes}));
 return db.transaction(async tx=>{
  const row=(await tx.query('SELECT data,revision FROM deltha_stores WHERE id=$1 FOR UPDATE',[storeId])).rows[0];if(!row)fail('Tienda no encontrada.',404);
  const existing=(await tx.query('SELECT data,fingerprint FROM deltha_sales WHERE store_id=$1 AND request_id=$2',[storeId,input.requestId])).rows[0];
  if(existing){if(existing.fingerprint!==fingerprint)fail('Ese intento de venta ya se guardó con otros datos. Actualizá los movimientos.',409);return existing.data;}
  await requireAccess(tx,storeId);
  const amountMode=input.amountSale!==undefined;
  if(!amountMode&&!(await sharedBusinessTools(tx,storeId,row.data.businessType)).retail)fail('La venta de productos está pausada. Podés registrar un servicio por importe o ítems libres.',409);
  const vatStatus=amountMode?(await (await import('./fiscal.mjs')).fiscalProfile(tx,storeId,'production'))?.vatStatus:null,priced=amountMode?null:await quoteDiscounts(tx,storeId,row.data,input.items,{code:input.couponCode});const {catalog,sale}=calculateSale(row.data,input,{priced,vatStatus,reservations:amountMode?[]:await activeReservations(tx,storeId)});
  if(input.expectedTotalCents!==undefined&&(!Number.isSafeInteger(input.expectedTotalCents)||input.expectedTotalCents!==sale.totalCents))fail('Los precios cambiaron desde que preparaste la venta. Actualizá precios y existencias y revisá el total antes de confirmar.',409);
  if(!amountMode)await tx.query('UPDATE deltha_stores SET data=$1,revision=revision+1 WHERE id=$2',[JSON.stringify(catalog),storeId]);
  await tx.query('INSERT INTO deltha_sales(id,store_id,request_id,fingerprint,data) VALUES($1,$2,$3,$4,$5)',[sale.id,storeId,input.requestId,fingerprint,JSON.stringify(sale)]);
  if(priced){await reserveDiscounts(tx,storeId,'sale',sale.id,priced);await useDiscounts(tx,storeId,'sale',sale.id,sale.id);}await attachDrawer(tx,storeId,sale.id,user);return sale;
 });
}
export async function voidSale(db,storeId,id,actorId=null,options={}){return db.transaction(tx=>voidSaleTransaction(tx,storeId,id,{actorId,...options}));}
export async function voidSaleTransaction(tx,storeId,id,{fiscalCredit=false,afterFiscalCredit=false,actorId=null}={}){if(!uuid(id))fail('Venta no válida.');
 const store=(await tx.query('SELECT data FROM deltha_stores WHERE id=$1 FOR UPDATE',[storeId])).rows[0];
 const row=(await tx.query('SELECT data FROM deltha_sales WHERE id=$1 AND store_id=$2 FOR UPDATE',[id,storeId])).rows[0];if(!row)fail('Venta no encontrada.',404);
 const sale=row.data;if(sale.status==='void')return sale;
 if(sale.serviceOperation){
  const commission=(await tx.query('SELECT state FROM deltha_service_team_commissions WHERE store_id=$1 AND closure_id=$2',
   [storeId,sale.serviceOperation.id])).rows[0];
  if(commission?.state==='paid')fail('El servicio tiene una comisión pagada. Revertí el pago desde Equipo antes de anular la venta.',409);
 }
 if(sale.status==='credit'){
  const account=(await tx.query('SELECT collected_cents FROM deltha_sale_accounts WHERE store_id=$1 AND sale_id=$2 FOR UPDATE',[storeId,id])).rows[0];
  if(!account||Number(account.collected_cents)!==0)fail('Esta cuenta tiene cobros registrados o requiere revisión. No se anuló la venta.',409);
 }
 if(!fiscalCredit&&(await tx.query('SELECT 1 FROM deltha_delivery_records WHERE store_id=$1 AND sale_id=$2 LIMIT 1',[storeId,id])).rows.length){
  fail('Esta venta tiene entregas registradas. Revisá la devolución antes de reponer stock.',409);
 }
 if(!fiscalCredit){
  const fiscal=(await tx.query(
   "SELECT kind,status,draft->>'totalCents' AS total FROM deltha_fiscal_documents WHERE sale_id=$1 AND store_id=$2 AND environment='production' AND status IN ('pending','authorized')",
   [id,storeId],
  )).rows;
  if(fiscal.length){
   const invoice=fiscal.find(document=>document.kind==='invoice'&&document.status==='authorized');
   const unsettled=fiscal.some(document=>document.status==='pending'||document.kind==='debit');
   const credited=fiscal.filter(document=>document.kind==='credit'&&document.status==='authorized').reduce((sum,document)=>sum+Number(document.total),0);
   if(!afterFiscalCredit||!invoice||unsettled||credited!==Number(invoice.total))fail('La venta tiene una factura emitida o pendiente. Solo podés anular la venta por separado después de autorizar la Nota de crédito por el total.',409);
  }else if(afterFiscalCredit)fail('No encontramos una nota de crédito autorizada para esta venta.',409);
 }
 for(const effect of sale.stockEffects){const product=store.data.products.find(p=>p.id===effect.productId);if(!product||product.stock===null)fail('No se encuentra el stock histórico de esta venta.',409);if(effect.lots.length){for(const allocation of effect.lots){const lot=product.lots.find(l=>l.id===allocation.id);if(!lot)fail('Falta un lote histórico. No se anuló la venta.',409);lot.quantity+=allocation.quantity;}}else if(product.lotTracking){const code='Devolución de venta anterior al control de lotes';let lot=product.lots.find(l=>l.code===code&&!l.expiresOn);if(!lot){if(product.lots.length>=100)fail('No hay lugar para el lote de devolución. No se anuló la venta.',409);lot={id:randomUUID(),code,expiresOn:'',quantity:0};product.lots.push(lot);}lot.quantity+=effect.quantity;}product.stock+=effect.quantity;if(product.stock>1000000000||product.lots.some(l=>l.quantity>1000000000))fail('La devolución supera el límite de existencias. No se anuló la venta.',409);}
 sale.status='void';sale.voidedAt=new Date().toISOString();
 if(sale.mode!=='amount'||sale.stockEffects.length)await tx.query('UPDATE deltha_stores SET data=$1,revision=revision+1 WHERE id=$2',[JSON.stringify(store.data),storeId]);
 await tx.query('UPDATE deltha_sales SET data=$1 WHERE id=$2 AND store_id=$3',[JSON.stringify(sale),id,storeId]);
 await tx.query("UPDATE deltha_sale_accounts SET status='void' WHERE store_id=$1 AND sale_id=$2",[storeId,id]);
 if(sale.serviceOperation)await tx.query("UPDATE deltha_service_team_commissions SET state='void' WHERE store_id=$1 AND closure_id=$2 AND state='accrued'",
  [storeId,sale.serviceOperation.id]);
 await audit(tx,actorId,'sale.voided',id,{storeId,amountCents:sale.totalCents,fiscalCredit:fiscalCredit||afterFiscalCredit});
 return sale;
 }
export async function saleList(db,storeId,{cursor,start,end,q}={}){
 const search=historySearch(q);
 let from=null,to=null;if(start||end){try{const range=dateBounds({period:'range',start,end});from=range.start;to=range.end;}catch(e){fail(e.message);}}
 let before=null,beforeId=null;if(cursor){try{if(typeof cursor!=='string'||cursor.length>250||!/^[a-zA-Z0-9_-]+$/.test(cursor))throw Error();const value=JSON.parse(Buffer.from(cursor,'base64url').toString('utf8'));if(!uuid(value.id)||typeof value.at!=='string'||value.at.length>50||!/^\d{4}-\d{2}-\d{2}[ T]([01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-](?:[01]\d|2[0-3])(?::?[0-5]\d)?)$/.test(value.at)||!validDate(value.at.slice(0,10))||!Number.isFinite(Date.parse(value.at)))throw Error();before=value.at;beforeId=value.id;}catch{fail('No se pudo leer la página de ventas. Volvé al inicio del historial.',400);}}
 const rows=(await db.query(`SELECT id,created_at::text AS sort_stamp,data FROM deltha_sales WHERE store_id=$1 AND ($4::text IS NULL OR (data->>'date'>=$4 AND data->>'date'<=$5)) AND ${historyMatch(saleSearchText,'$6')} AND ($2::timestamptz IS NULL OR (created_at,id)<($2::timestamptz,$3::uuid)) ORDER BY created_at DESC,id DESC LIMIT 201`,[storeId,before,beforeId,from,to,search])).rows,shown=rows.slice(0,200),last=shown.at(-1),totals=(await db.query(`SELECT coalesce(sum((data->>'totalCents')::bigint) FILTER (WHERE data->>'status' IN ('paid','credit')),0)::text AS total,coalesce(sum((data->>'totalCents')::bigint) FILTER (WHERE data->>'status' IN ('paid','credit') AND data->>'date'=$2),0)::text AS today,count(*) FILTER (WHERE data->>'status' IN ('paid','credit'))::integer AS count,count(*)::integer AS records FROM deltha_sales WHERE store_id=$1 AND ($3::text IS NULL OR (data->>'date'>=$3 AND data->>'date'<=$4)) AND ${historyMatch(saleSearchText,'$5')}`,[storeId,today(),from,to,search])).rows[0];
 return{sales:shown.map(row=>row.data),totalRecords:totals.records,nextCursor:rows.length>200?Buffer.from(JSON.stringify({at:last.sort_stamp,id:last.id})).toString('base64url'):null,summary:{totalCents:Number(totals.total),todayCents:Number(totals.today),count:totals.count}};
}
