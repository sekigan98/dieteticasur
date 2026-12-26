import test from 'node:test';
import assert from 'node:assert/strict';
import {createHandler} from '../netlify/functions/sur-api.mjs';
import {defaultSettings,buildMessage} from '../lib/catalog.mjs';
import {inventoryToday} from '../lib/inventory.mjs';
import {reconcileStockPools} from '../lib/stock.mjs';
import {couponState,discountForSubtotal,netItemAmounts,netSaleTotal} from '../lib/coupons.mjs';
import {receiptData,orderReceiptData,buildReceiptPdf} from '../lib/receipt.mjs';
import {buildFiscalDraft,anonymousConsumerFinal} from '../lib/fiscal.mjs';
import {normalizeEntry,financeReport} from '../lib/finance.mjs';
import {productSalesReport} from '../lib/sales.mjs';
import {orderRevision} from '../lib/order-edit.mjs';
process.env.ADMIN_PASSWORD='coupon-tests-only';process.env.ADMIN_SESSION_SECRET='d'.repeat(64);
function memory(){const rows=new Map();return {async get(k){return structuredClone(rows.get(k)?.data??null)},async getWithMetadata(k){return structuredClone(rows.get(k)??null)},async setJSON(k,data,o={}){const old=rows.get(k);if(o.onlyIfNew&&old||o.onlyIfMatch&&old?.etag!==o.onlyIfMatch)return{modified:false};rows.set(k,{data:structuredClone(data),etag:crypto.randomUUID()});return{modified:true};}};}
async function setup({reserve=true}={}){
 const stores={catalog:memory(),finance:memory(),fiscal:memory(),security:memory(),images:memory()},handler=createHandler(()=>stores);let cookie='';
 const call=(path,method='GET',body,admin=true)=>handler(new Request('https://sur.test/api/'+path,{method,headers:{origin:'https://sur.test','content-type':'application/json',...(admin&&cookie?{cookie}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})}),{ip:'coupons-test'});
 const login=await call('session','POST',{password:process.env.ADMIN_PASSWORD});cookie=login.headers.get('set-cookie').split(';')[0];
 const p={id:'almendra',name:'Almendras',category:'Frutos secos',description:'',basis:'weight',baseGrams:100,min:50,step:50,priceCents:100000,active:true,featured:true,image:'',stockMode:'shared',stockUnit:'g',stockQuantity:2000,stockUnits:1};
 await stores.catalog.setJSON('catalog',{products:[p],version:'catalog-coupons',stockVersion:'stock-coupons',published:true,settings:{...defaultSettings,paymentMethods:['Efectivo'],reserveOrderStock:reserve},stockPools:reconcileStockPools({},[p])});
 const month=inventoryToday().slice(0,7),year=inventoryToday().slice(0,4);
 const intent=(extra={})=>({requestId:crypto.randomUUID(),intentMonth:month,items:[{id:p.id,quantity:100}],customer:'Cliente de prueba',payment:'Efectivo',fulfillment:'local',catalogVersion:'catalog-coupons',couponCode:'FIESTAS10',...extra});
 async function coupon(extra={}){const r=await call('admin/coupons','POST',{action:'save',coupon:{id:crypto.randomUUID(),code:'FIESTAS10',type:'percent',value:1000,maxUses:1,expiresAt:'',active:true,...extra},expectedUpdatedAt:''});assert.equal(r.status,200,JSON.stringify(await r.clone().json()));await call('admin/coupons','POST',{action:'settings',enabled:true});return (await r.json()).coupons.at(-1);}
 async function row(id){return (await stores.finance.get('web-orders-'+month)).orders.find(o=>o.id===id);}
 async function confirm(id){const order=await row(id);return call('admin/orders?month='+month,'POST',{id,action:'confirm',revision:orderRevision(order),paid:true,date:inventoryToday(),method:'cash'});}
 const ledger=async()=>couponState(await stores.catalog.get('catalog'));
 return {stores,call,month,year,intent,coupon,row,confirm,ledger};
}
test('redondeo de porcentajes, topes de monto fijo y distribución no negativa al centavo',()=>{
 const rule={id:'rule',code:'CENTAVOS',type:'percent',value:5000};assert.equal(discountForSubtotal(rule,1).amountCents,1);
 assert.equal(discountForSubtotal({...rule,type:'fixed',value:5000},1000).amountCents,1000);
 const entry={items:[{totalCents:1},{totalCents:1},{totalCents:1}],discount:{amountCents:2}};const values=netItemAmounts(entry);assert.equal(values.reduce((a,b)=>a+b,0),1);assert.ok(values.every(v=>v>=0));
});
test('cupones privados, activación explícita y vista previa sin reservar ni consumir',async()=>{
 const t=await setup();assert.equal((await t.call('admin/coupons','GET',undefined,false)).status,401);const c=await t.coupon();
 const pub=await(await t.call('catalog','GET',undefined,false)).json();assert.equal(pub.discountCodesEnabled,true);assert.equal(pub.coupons,undefined);assert.doesNotMatch(JSON.stringify(pub),/FIESTAS10|usedCount|holds/);
 const preview=await t.call('coupon-preview','POST',{code:c.code,items:t.intent().items,catalogVersion:'catalog-coupons'},false);assert.equal(preview.status,200);assert.equal((await preview.json()).totalCents,90000);
 let state=await t.ledger();assert.equal(state.entries[0].usedCount,0);assert.deepEqual(state.entries[0].holds,{});
 await t.call('admin/coupons','POST',{action:'settings',enabled:false});assert.equal((await t.call('coupon-preview','POST',{code:c.code,items:t.intent().items,catalogVersion:'catalog-coupons'},false)).status,400);
});
test('dos clientes no pueden reservar el mismo uso; confirmar o reintentar consume una sola vez',async()=>{
 const t=await setup();await t.coupon();const a=t.intent(),b=t.intent();
 const results=await Promise.all([t.call('orders','POST',a,false),t.call('orders','POST',b,false)]);assert.deepEqual(results.map(r=>r.status).sort(),[201,400]);
 const intent=results[0].status===201?a:b,result=results.find(r=>r.status===201),saved=await result.json();assert.equal(saved.quote.subtotalCents,100000);assert.equal(saved.quote.discount.amountCents,10000);assert.equal(saved.quote.totalCents,90000);
 assert.equal((await t.call('orders','POST',intent,false)).status,200);let state=await t.ledger();assert.equal(Object.keys(state.entries[0].holds).length,1);assert.equal(state.entries[0].usedCount,0);
 assert.equal((await t.confirm(intent.requestId)).status,200);assert.equal((await t.confirm(intent.requestId)).status,200);state=await t.ledger();assert.equal(state.entries[0].usedCount,1);assert.equal(Object.keys(state.entries[0].holds).length,0);
 const finance=await t.stores.finance.get('year-'+t.year);assert.equal(finance.entries.length,1);assert.equal(finance.entries[0].amountCents,90000);assert.equal(finance.entries[0].discount.code,'FIESTAS10');assert.equal((await t.stores.catalog.get('catalog')).stockPools['["almendra",""]'].quantity,1900);
 assert.equal((await t.call('orders','POST',t.intent(),false)).status,400);
});
test('rechazar libera el cupón y el stock; el código puede reservarse en otro pedido',async()=>{
 const t=await setup();await t.coupon();const a=t.intent();assert.equal((await t.call('orders','POST',a,false)).status,201);
 assert.equal((await t.call('admin/orders?month='+t.month,'POST',{id:a.requestId,action:'reject'})).status,200);assert.equal((await t.call('admin/orders?month='+t.month,'POST',{id:a.requestId,action:'reject'})).status,200);
 assert.equal(Object.keys((await t.ledger()).entries[0].holds).length,0);assert.equal((await t.ledger()).entries[0].usedCount,0);assert.equal((await t.stores.catalog.get('catalog')).stockPools['["almendra",""]'].quantity,2000);
 assert.equal((await t.call('orders','POST',t.intent(),false)).status,201);
});
test('vencimiento y cantidad de usos se verifican en servidor, incluso con el carrito alterado',async()=>{
 const t=await setup();await t.coupon({expiresAt:new Date(Date.now()-1000).toISOString()});assert.equal((await t.call('orders','POST',t.intent({discount:{amountCents:1},totalCents:1}),false)).status,400);assert.equal(Object.keys((await t.ledger()).entries[0].holds).length,0);
 const r=await t.call('admin/coupons','POST',{action:'save',coupon:{id:crypto.randomUUID(),code:'POR_TIEMPO',type:'fixed',value:20000,maxUses:null,expiresAt:new Date(Date.now()+3600000).toISOString(),active:true}});assert.equal(r.status,200);
 const intent=t.intent({couponCode:'por_tiempo'});const result=await t.call('orders','POST',intent,false);assert.equal(result.status,201);assert.equal((await result.json()).quote.totalCents,80000);
});
test('el pedido reservado conserva su descuento aunque se pause o venza el código después',async()=>{
 const t=await setup();let c=await t.coupon();const intent=t.intent();await t.call('orders','POST',intent,false);
 let updated=await t.call('admin/coupons','POST',{action:'save',coupon:{...c,value:2000},expectedUpdatedAt:c.updatedAt});assert.equal(updated.status,409);
 updated=await t.call('admin/coupons','POST',{action:'save',coupon:{...c,active:false,expiresAt:new Date(Date.now()-1000).toISOString()},expectedUpdatedAt:c.updatedAt});assert.equal(updated.status,200);
 assert.equal((await t.confirm(intent.requestId)).status,200);assert.equal((await t.ledger()).entries[0].usedCount,1);
});
test('editar gramos recalcula el descuento sin ocupar un segundo uso y los comprobantes cuadran',async()=>{
 const t=await setup();await t.coupon();const intent=t.intent();await t.call('orders','POST',intent,false);let order=await t.row(intent.requestId);
 const result=await t.call('admin/orders?month='+t.month,'POST',{id:order.id,action:'edit',editId:crypto.randomUUID(),reviewed:true,revision:orderRevision(order),catalogVersion:'catalog-coupons',items:[{productId:'almendra',quantity:250}],notes:'Peso ajustado'});assert.equal(result.status,200,JSON.stringify(await result.clone().json()));order=(await result.json()).order;
 assert.equal(order.quote.discount.amountCents,25000);assert.equal(order.quote.totalCents,225000);assert.equal(Object.keys((await t.ledger()).entries[0].holds).length,1);
 const pending=orderReceiptData(order);assert.equal(pending.lines.reduce((sum,line)=>sum+line.totalCents,0),225000);assert.match(buildMessage(order.quote,defaultSettings,order.reference),/FIESTAS10/);
 const confirmation=await t.confirm(order.id);assert.equal(confirmation.status,200,JSON.stringify(await confirmation.clone().json()));const sale=(await confirmation.json()).sale;
 const receipt=receiptData(sale);assert.equal(receipt.lines.reduce((sum,line)=>sum+line.totalCents,0),sale.amountCents);assert.equal(buildFiscalDraft(sale,anonymousConsumerFinal(),{}).lines.reduce((sum,line)=>sum+line.totalCents,0),sale.amountCents);
 const finance=await t.stores.finance.get('year-'+t.year);assert.equal(financeReport(finance,'all').grossCents,225000);assert.equal(productSalesReport(finance).revenueCents,225000);assert.equal(netSaleTotal(sale.items,sale.discount),225000);
 assert.throws(()=>normalizeEntry({...sale,discount:{...sale.discount,amountCents:1}},finance.settings,Number(t.year),null,true),/descuento/);
});
test('un descuento total permite pedido y comprobante comercial sin inventar un cobro',async()=>{
 const t=await setup({reserve:false});await t.coupon({type:'fixed',value:500000});const intent=t.intent();const result=await t.call('orders','POST',intent,false);assert.equal(result.status,201);assert.equal((await result.json()).quote.totalCents,0);
 const confirmed=await t.confirm(intent.requestId);assert.equal(confirmed.status,200,JSON.stringify(await confirmed.clone().json()));const sale=(await confirmed.json()).sale;assert.equal(sale.amountCents,0);assert.equal(sale.payments.length,0);assert.equal(receiptData(sale).totalCents,0);assert.throws(()=>buildFiscalDraft(sale,anonymousConsumerFinal(),{}),/total/);const pdf=await buildReceiptPdf(sale,defaultSettings);assert.equal(Buffer.from(pdf.subarray(0,4)).toString(),'%PDF');assert.equal((await t.ledger()).entries[0].usedCount,1);
});
test('un corte al guardar se recupera con una sola reserva y un único pedido',async()=>{
 const t=await setup();await t.coupon();const intent=t.intent(),original=t.stores.finance.setJSON;
 t.stores.finance.setJSON=async()=>{throw Error('Corte simulado');};assert.equal((await t.call('orders','POST',intent,false)).status,503);assert.ok((await t.stores.catalog.get('catalog')).inventoryPending);
 t.stores.finance.setJSON=original;const retry=await t.call('orders','POST',intent,false);assert.equal(retry.status,200);assert.equal(Object.keys((await t.ledger()).entries[0].holds).length,1);assert.equal((await t.stores.finance.get('web-orders-'+t.month)).orders.length,1);
});
test('un descuento enviado directamente al registro de ventas no evita la reserva del código',async()=>{
 const t=await setup(),finance=await(await t.call('admin/finance?year='+t.year)).json();const result=await t.call('admin/finance?year='+t.year,'POST',{action:'saveEntry',version:finance.version,generation:finance.generation,entry:{id:'fake-discount',kind:'sale',date:inventoryToday(),title:'Venta',category:'Ventas',items:[{productId:'almendra',quantity:100}],payments:[{method:'cash',grossCents:1}],discount:{id:'falso',code:'FALSO',type:'fixed',value:99999,amountCents:99999,subtotalCents:100000}}});assert.equal(result.status,400);assert.equal((await t.stores.finance.get('year-'+t.year)),null);
});
test('si cambia un descuento después de mostrarlo, se pide revisar el nuevo total antes de reservar',async()=>{
 const t=await setup(),c=await t.coupon();
 const preview=await(await t.call('coupon-preview','POST',{code:c.code,items:t.intent().items,catalogVersion:'catalog-coupons'},false)).json();
 assert.equal((await t.call('admin/coupons','POST',{action:'save',coupon:{...c,value:500},expectedUpdatedAt:c.updatedAt})).status,200);
 const intent=t.intent({couponPreview:preview.discount}),stale=await t.call('orders','POST',intent,false);assert.equal(stale.status,400);assert.match((await stale.json()).error,/descuento cambió/);assert.equal(Object.keys((await t.ledger()).entries[0].holds).length,0);
 const refreshed=await(await t.call('coupon-preview','POST',{code:c.code,items:intent.items,catalogVersion:'catalog-coupons'},false)).json();
 const saved=await t.call('orders','POST',{...intent,couponPreview:refreshed.discount},false);assert.equal(saved.status,201);assert.equal((await saved.json()).quote.totalCents,95000);
});

test('reemplazar un cupón reservado por descuento manual libera el uso y confirmar no lo consume',async()=>{
 const t=await setup();await t.coupon();const intent=t.intent();assert.equal((await t.call('orders','POST',intent,false)).status,201);const order=await t.row(intent.requestId);
 assert.equal(Object.keys((await t.ledger()).entries[0].holds).length,1);
 const r=await t.call('admin/orders?month='+t.month,'POST',{id:order.id,action:'edit',editId:crypto.randomUUID(),revision:orderRevision(order),catalogVersion:'catalog-coupons',reviewed:true,items:[{productId:'almendra',quantity:100}],discount:{source:'manual',type:'fixed',value:5000}});assert.equal(r.status,200,await r.clone().text());assert.equal(Object.keys((await t.ledger()).entries[0].holds).length,0);assert.equal((await t.confirm(order.id)).status,200);assert.equal((await t.ledger()).entries[0].usedCount,0);
 const second=await t.call('orders','POST',t.intent(),false);assert.equal(second.status,201,await second.clone().text());
});
