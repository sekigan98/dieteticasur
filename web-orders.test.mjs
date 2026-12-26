import {orderReceiptData} from '../lib/receipt.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import {createHandler} from '../netlify/functions/sur-api.mjs';import {defaultSettings,validateProducts} from '../lib/catalog.mjs';import {inventoryToday,expiryRows,publicProducts} from '../lib/inventory.mjs';import {reconcileStockPools} from '../lib/stock.mjs';import {findBarcode} from '../lib/barcodes.mjs';
process.env.ADMIN_PASSWORD='test-password-privado-2026';process.env.ADMIN_SESSION_SECRET='web-orders-fixture-'.repeat(4);
function blob(){const rows=new Map();return{async get(k){return structuredClone(rows.get(k)?.data??null);},async getWithMetadata(k){return structuredClone(rows.get(k)??null);},async setJSON(k,data,o={}){const old=rows.get(k);if(o.onlyIfNew&&old||o.onlyIfMatch&&old?.etag!==o.onlyIfMatch)return{modified:false};rows.set(k,{data:structuredClone(data),etag:randomUUID()});return{modified:true};}};}
async function harness(){const stores={catalog:blob(),finance:blob(),fiscal:blob(),security:blob(),images:blob()},h=createHandler(()=>stores),today=inventoryToday(),month=today.slice(0,7);const product={id:'taza',name:'Taza Sur',category:'Almacén',basis:'unit',baseGrams:100,min:1,step:1,priceCents:125000,active:true,image:'',stockMode:'shared',stockUnit:'unit',stockQuantity:10,stockUnits:1,barcode:'00001234',expiresOn:today};await stores.catalog.setJSON('catalog',{version:'fixture-catalog',published:true,settings:defaultSettings,products:[product],stockPools:reconcileStockPools({},[product])});const req=(path,method='GET',body,cookie,origin='https://sur.test')=>h(new Request('https://sur.test/api/'+path,{method,headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},...(body?{body:JSON.stringify(body)}:{})}),{ip:randomUUID()});const login=await req('session','POST',{password:process.env.ADMIN_PASSWORD}),cookie=login.headers.get('set-cookie').split(';')[0];const body=()=>({requestId:randomUUID(),intentMonth:month,catalogVersion:'fixture-catalog',customer:'Cliente de prueba',phone:'2231234567',payment:'Efectivo',fulfillment:'local',notes:'Retiro por la tarde',items:[{id:'taza',quantity:2}]});return{stores,req,cookie,body,month,today,product};}
async function confirm(t,id){return t.req('admin/orders?month='+t.month,'POST',{id,action:'confirm',paid:true,method:'cash',date:t.today},t.cookie);}
test('a saved web order is private, immutable and leaves stock unchanged until paid confirmation',async()=>{const t=await harness(),body=t.body(),r=await t.req('orders','POST',body);assert.equal(r.status,201);const result=await r.json();assert.match(result.reference,/^DS-/);assert.match(decodeURIComponent(result.whatsappUrl),/Taza Sur/);assert.equal((await t.stores.catalog.get('catalog')).products[0].stockQuantity,10);assert.equal((await t.req('admin/orders')).status,401);assert.equal((await t.req('orders','POST',body,undefined,'https://otro.test')).status,403);assert.equal((await(await t.req('orders','POST',body)).json()).reference,result.reference);assert.equal((await t.req('orders','POST',{...body,customer:'Otro nombre'})).status,409);const pub=await(await t.req('catalog')).json();assert.equal(pub.products[0].barcode,undefined);assert.equal(pub.products[0].expiresOn,undefined);const list=await(await t.req('admin/orders?month='+t.month,'GET',undefined,t.cookie)).json();assert.equal(list.orders.length,1);assert.equal(list.orders[0].quote.customer,body.customer);const noPayment=await t.req('admin/orders?month='+t.month,'POST',{id:body.requestId,action:'confirm',paid:false},t.cookie);assert.equal(noPayment.status,400);});
test('concurrent confirmations and retries record one sale and deduct one quantity',async()=>{const t=await harness(),body=t.body();await t.req('orders','POST',body);const results=await Promise.all([confirm(t,body.requestId),confirm(t,body.requestId)]);assert.ok(results.some(r=>r.status===200),JSON.stringify(await Promise.all(results.map(r=>r.clone().text()))));for(const r of results)assert.ok([200,409].includes(r.status),await r.text());assert.equal((await confirm(t,body.requestId)).status,200);const finance=await(await t.req('admin/finance?year='+t.today.slice(0,4),'GET',undefined,t.cookie)).json();assert.equal(finance.entries.filter(e=>e.id==='web-'+body.requestId).length,1);const catalog=await(await t.req('admin/catalog','GET',undefined,t.cookie)).json();assert.equal(catalog.products[0].stockQuantity,8);assert.equal(finance.entries[0].amountCents,250000);});
test('a lost order-status write after sale creation can be recovered without repeating stock effects',async()=>{const t=await harness(),body=t.body();await t.req('orders','POST',body);const original=t.stores.finance.setJSON;let interrupted=true;t.stores.finance.setJSON=async(k,data,...rest)=>{if(interrupted&&k.startsWith('web-orders-')&&data.orders?.some(o=>o.status==='confirmed'))throw Error('network interrupted after sale');return original(k,data,...rest);};const interruptedResponse=await confirm(t,body.requestId);assert.equal(interruptedResponse.status,503,await interruptedResponse.text());interrupted=false;assert.equal((await confirm(t,body.requestId)).status,200);const catalog=await(await t.req('admin/catalog','GET',undefined,t.cookie)).json();assert.equal(catalog.products[0].stockQuantity,8);const finance=await(await t.req('admin/finance?year='+t.today.slice(0,4),'GET',undefined,t.cookie)).json();assert.equal(finance.entries.length,1);});
test('rechazar libera el pedido y confirmar conserva el precio acordado aunque aumente en el catálogo',async()=>{const t=await harness(),a=t.body();await t.req('orders','POST',a);assert.equal((await t.req('admin/orders?month='+t.month,'POST',{id:a.requestId,action:'reject'},t.cookie)).status,200);assert.equal((await confirm(t,a.requestId)).status,409);const b=t.body();await t.req('orders','POST',b);const stored=await t.stores.catalog.get('catalog');stored.products[0].priceCents=150000;await t.stores.catalog.setJSON('catalog',stored);const changed=await confirm(t,b.requestId);assert.equal(changed.status,200);const sale=(await changed.json()).sale;assert.equal(sale.amountCents,250000);assert.equal(sale.items[0].priceCents,125000);assert.equal((await catalog(t)).products[0].stockQuantity,8);});
test('barcodes preserve leading zeroes, identify variants, reject duplicates and stay private with expiry dates',async()=>{const t=await harness(),[p]=validateProducts([t.product]);assert.equal(findBarcode([p],'00001234').id,p.id);assert.equal(findBarcode([p],'1234'),null);assert.throws(()=>validateProducts([p,{...p,id:'otro',name:'Otro producto'}]),/código/i);assert.equal(expiryRows([p],{today:t.today,warningDays:30})[0].productName,'Taza Sur');assert.equal(publicProducts([p])[0].expiresOn,undefined);});
test('stock-unit conflicts return the exact product and keep the previously persisted catalog intact',async()=>{const t=await harness(),base=await(await t.req('admin/catalog','GET',undefined,t.cookie)).json();base.products[0].stockUnit='g';const r=await t.req('admin/catalog','PUT',base,t.cookie);assert.equal(r.status,400);const e=await r.json();assert.match(e.error,/Taza Sur/);assert.equal(e.details.productId,'taza');assert.equal((await t.stores.catalog.get('catalog')).products[0].stockUnit,'unit');});

async function reserve(t,enabled=true){const raw=await t.stores.catalog.get('catalog');raw.settings={...raw.settings,reserveOrderStock:enabled};await t.stores.catalog.setJSON('catalog',raw);}
async function catalog(t){return (await t.req('admin/catalog','GET',undefined,t.cookie)).json();}

test('un pedido con reserva bloquea el cambio de unidad hasta que se libera el stock',async()=>{
 const t=await harness();await reserve(t);
 const order=t.body(),saved=await t.req('orders','POST',order);
 assert.equal(saved.status,201);assert.equal((await saved.json()).reserved,true);
 const before=await catalog(t),product=before.products[0];
 const recount={...product,stockUnit:'g',stockQuantity:2000,stockUnits:200,stockRecount:{'':'g'}};
 const blocked=await t.req('admin/catalog','PUT',{...before,baseCatalog:before,products:[recount]},t.cookie);
 assert.equal(blocked.status,400);assert.match((await blocked.json()).error,/stock reservado/);
 assert.equal((await catalog(t)).products[0].stockUnit,'unit');
 assert.equal((await t.req('admin/orders?month='+t.month,'POST',{id:order.requestId,action:'reject'},t.cookie)).status,200);
 const released=await catalog(t);
 const result=await t.req('admin/catalog','PUT',{...released,baseCatalog:released,products:[recount]},t.cookie);
 assert.equal(result.status,200,await result.clone().text());
 assert.equal((await result.json()).products[0].stockQuantity,2000);
});
async function counterSale(t,items){const state=await(await t.req('admin/finance?year='+t.today.slice(0,4),'GET',undefined,t.cookie)).json();const products=(await catalog(t)).products;const total=items.reduce((n,i)=>{const p=products.find(p=>p.id===i.productId),v=i.variantId?p.variants.find(v=>v.id===i.variantId):p;return n+Math.round((v.inheritPrice?p.priceCents:v.priceCents)*i.quantity/(v.basis==='weight'?v.baseGrams:1));},0);return t.req('admin/finance?year='+t.today.slice(0,4),'POST',{action:'saveEntry',version:state.version,generation:state.generation,entry:{id:randomUUID(),kind:'sale',date:t.today,title:'Venta mostrador',category:'Ventas',notes:'',saleScope:'single',items,payments:[{method:'cash',grossCents:total}]}},t.cookie);}
test('optional reservations protect stock from counter sales and are consumed once on paid confirmation',async()=>{
 const t=await harness();await reserve(t);const body=t.body(),saved=await t.req('orders','POST',body);assert.equal(saved.status,201);assert.equal((await saved.json()).reserved,true);
 let c=await catalog(t);assert.equal(c.products[0].stockQuantity,10);assert.equal(c.products[0].stockReservedQuantity,2);assert.equal(c.stockReservations,undefined);
 const tooMany=await counterSale(t,[{productId:'taza',quantity:9}]);assert.equal(tooMany.status,400,await tooMany.text());
 const pos=await counterSale(t,[{productId:'taza',quantity:8}]);assert.equal(pos.status,200,await pos.text());
 c=await catalog(t);assert.equal(c.products[0].stockQuantity,2);assert.equal(c.products[0].stockReservedQuantity,2);
 const done=await confirm(t,body.requestId);assert.equal(done.status,200,await done.text());assert.equal((await confirm(t,body.requestId)).status,200);
 c=await catalog(t);assert.equal(c.products[0].stockQuantity,0);assert.equal(c.products[0].stockReservedQuantity,0);
 assert.equal((await t.req('admin/orders?month='+t.month,'POST',{id:body.requestId,action:'reject'},t.cookie)).status,409);
});
test('rejection releases the original reservation even after disabling new reservations',async()=>{
 const t=await harness();await reserve(t);const body=t.body();await t.req('orders','POST',body);await reserve(t,false);
 assert.equal((await(await t.req('orders','POST',body)).json()).reserved,true);assert.equal((await catalog(t)).products[0].stockReservedQuantity,2);
 for(let i=0;i<2;i++)assert.equal((await t.req('admin/orders?month='+t.month,'POST',{id:body.requestId,action:'reject'},t.cookie)).status,200);
 const c=await catalog(t);assert.equal(c.products[0].stockQuantity,10);assert.equal(c.products[0].stockReservedQuantity,0);
 const b=t.body();assert.equal((await(await t.req('orders','POST',b)).json()).reserved,false);
});
test('simultaneous orders cannot reserve more than the available stock and retries do not reserve twice',async()=>{
 const t=await harness();await reserve(t);const a={...t.body(),items:[{id:'taza',quantity:6}]},b={...t.body(),items:[{id:'taza',quantity:6}]};
 const results=await Promise.all([t.req('orders','POST',a),t.req('orders','POST',b)]);assert.deepEqual(results.map(r=>r.status).sort(),[201,400]);
 const winner=results[0].status===201?a:b;assert.equal((await t.req('orders','POST',winner)).status,200);assert.equal((await catalog(t)).products[0].stockReservedQuantity,6);
});
test('reservations use individual eggs shared by docena and maple, not presentation counts',async()=>{
 const t=await harness(),raw=await t.stores.catalog.get('catalog');
 const p={...t.product,id:'huevos',name:'Huevos',stockQuantity:36,barcode:'',variants:[{id:'docena',name:'Docena',basis:'unit',baseGrams:100,min:1,step:1,inheritPrice:true,priceCents:125000,stockUnits:12,active:true,barcode:'01234567'},{id:'maple',name:'Maple',basis:'unit',baseGrams:100,min:1,step:1,inheritPrice:false,priceCents:300000,stockUnits:30,active:true,barcode:'07654321'}]};
 raw.products=validateProducts([p]);raw.stockPools=reconcileStockPools({},raw.products);raw.settings.reserveOrderStock=true;await t.stores.catalog.setJSON('catalog',raw);
 const body={...t.body(),items:[{id:'huevos',variantId:'docena',quantity:1}]};assert.equal((await t.req('orders','POST',body)).status,201);assert.equal((await catalog(t)).products[0].stockReservedQuantity,12);
 assert.equal((await counterSale(t,[{productId:'huevos',variantId:'maple',quantity:1}])).status,400);
 const pos=await counterSale(t,[{productId:'huevos',variantId:'docena',quantity:2}]);assert.equal(pos.status,200,await pos.text());
 const r=await confirm(t,body.requestId);assert.equal(r.status,200,await r.text());assert.equal((await catalog(t)).products[0].stockQuantity,0);
});
test('catalog edits cannot remove reserved stock or change its conversion',async()=>{
 const t=await harness();await reserve(t);await t.req('orders','POST',t.body());const c=await catalog(t);
 for(const patch of [{stockQuantity:1},{stockMode:'off'},{stockUnits:2}]){const r=await t.req('admin/catalog','PUT',{...c,products:c.products.map(p=>({...p,...patch}))},t.cookie);assert.equal(r.status,400,await r.text());}
 const r=await t.req('admin/catalog','PUT',{...c,products:[]},t.cookie);assert.equal(r.status,400);
 assert.equal((await catalog(t)).products[0].stockReservedQuantity,2);
});
test('an interrupted order write is recovered with exactly one reservation',async()=>{
 const t=await harness();await reserve(t);const body=t.body(),write=t.stores.finance.setJSON;let fail=true;
 t.stores.finance.setJSON=async(k,...args)=>{if(fail&&k.startsWith('web-orders-'))throw Error('order write interrupted');return write(k,...args);};
 assert.equal((await t.req('orders','POST',body)).status,503);fail=false;
 assert.equal((await t.req('orders','POST',body)).status,200);assert.equal((await catalog(t)).products[0].stockReservedQuantity,2);
 assert.equal((await t.stores.finance.get('web-orders-'+t.month)).orders.length,1);
});
test('el aumento de precio conserva la cotización y consume una sola vez la reserva original',async()=>{
 const t=await harness();await reserve(t);const body=t.body();await t.req('orders','POST',body);const raw=await t.stores.catalog.get('catalog');raw.products[0].priceCents+=100;await t.stores.catalog.setJSON('catalog',raw);
 const r=await confirm(t,body.requestId);assert.equal(r.status,200);const sale=(await r.json()).sale;assert.equal(sale.items[0].priceCents,125000);assert.equal(sale.amountCents,250000);assert.equal((await catalog(t)).products[0].stockReservedQuantity,0);assert.equal((await catalog(t)).products[0].stockQuantity,8);assert.equal((await confirm(t,body.requestId)).status,200);assert.equal((await catalog(t)).products[0].stockQuantity,8);
});
test('a scanned product is saved alone without replacing catalog settings or current stocks',async()=>{
 const t=await harness();await reserve(t);await t.req('orders','POST',t.body());
 const product={...t.product,id:'nuevo',barcode:'00009999',name:'Producto nuevo',stockQuantity:20};
 const r=await t.req('admin/catalog','POST',{action:'addScannedProduct',product,settings:{whatsapp:'123'}},t.cookie);assert.equal(r.status,201,await r.clone().text());
 const c=await r.json();assert.equal(c.products.length,2);assert.equal(c.products[0].stockQuantity,10);assert.equal(c.products[0].stockReservedQuantity,2);assert.equal(c.settings.whatsapp,defaultSettings.whatsapp);
 assert.equal((await t.req('admin/catalog','POST',{action:'addScannedProduct',product:{...product,id:'duplicado'}},t.cookie)).status,400);
 assert.equal((await t.req('admin/catalog','POST',{action:'addScannedProduct',product})).status,401);
});
test('payment legends are validated and snapshotted from the store, not from customer input',async()=>{
 const t=await harness(),raw=await t.stores.catalog.get('catalog'),note='Se abona en el momento de recepcionar el envío o recibir el pedido';raw.settings.paymentNotes={Efectivo:note};await t.stores.catalog.setJSON('catalog',raw);
 const body={...t.body(),paymentNote:'Texto falsificado'},r=await t.req('orders','POST',body),result=await r.json();assert.equal(r.status,201);assert.equal(result.quote.paymentNote,note);assert.ok(decodeURIComponent(result.whatsappUrl).includes(note));
 const c=await catalog(t);c.settings.paymentNotes.Efectivo='x'.repeat(501);assert.equal((await t.req('admin/catalog','PUT',c,t.cookie)).status,400);
});
test('gram reservations and separate presentations protect the correct stock pools',async()=>{
 const t=await harness(),raw=await t.stores.catalog.get('catalog');
 const weight={...t.product,id:'harina',name:'Harina',barcode:'',basis:'weight',baseGrams:100,min:50,step:50,stockQuantity:1000,stockUnit:'g'};
 const separate={...t.product,id:'snack',name:'Snack',barcode:'',stockMode:'separate',variants:[{id:'a',name:'Salado',basis:'unit',baseGrams:100,min:1,step:1,inheritPrice:true,priceCents:125000,stockQuantity:3,active:true},{id:'b',name:'Dulce',basis:'unit',baseGrams:100,min:1,step:1,inheritPrice:true,priceCents:125000,stockQuantity:5,active:true}]};
 raw.products=validateProducts([weight,separate]);raw.stockPools=reconcileStockPools({},raw.products);raw.settings.reserveOrderStock=true;await t.stores.catalog.setJSON('catalog',raw);
 const a={...t.body(),items:[{id:'harina',quantity:600},{id:'snack',variantId:'a',quantity:3}]};assert.equal((await t.req('orders','POST',a)).status,201);
 assert.equal((await t.req('orders','POST',{...t.body(),items:[{id:'harina',quantity:450}]})).status,400);
 assert.equal((await counterSale(t,[{productId:'harina',quantity:400},{productId:'snack',variantId:'b',quantity:5}])).status,200);
 assert.equal((await confirm(t,a.requestId)).status,200);const c=await catalog(t);assert.equal(c.products[0].stockQuantity,0);assert.deepEqual(c.products[1].variants.map(v=>v.stockQuantity),[0,0]);
});
test('expired lots cannot be reserved and counter sales preserve enough valid lots for held orders',async()=>{
 const t=await harness(),raw=await t.stores.catalog.get('catalog');
 raw.products=validateProducts([{...t.product,expiresOn:'',lotTracking:true,lots:[{id:'old',code:'Vencido',variantId:'',quantity:4,expiresOn:'2020-01-01',receivedOn:'',customFields:[]},{id:'new',code:'Vigente',variantId:'',quantity:6,expiresOn:'',receivedOn:'',customFields:[]}]}]);raw.stockPools=reconcileStockPools({},raw.products);raw.settings.reserveOrderStock=true;await t.stores.catalog.setJSON('catalog',raw);
 const body={...t.body(),items:[{id:'taza',quantity:4}]};assert.equal((await t.req('orders','POST',body)).status,201);
 assert.equal((await counterSale(t,[{productId:'taza',quantity:3}])).status,400);assert.equal((await counterSale(t,[{productId:'taza',quantity:2}])).status,200);
 const r=await confirm(t,body.requestId);assert.equal(r.status,200,await r.text());const p=(await catalog(t)).products[0];assert.equal(p.stockQuantity,4);assert.equal(p.stockSellableQuantity,0);assert.equal(p.lots.find(l=>l.id==='old').quantity,4);
});
test('a monthly-order conflict rolls reservation state back before a safe retry',async()=>{
 const t=await harness();await reserve(t);const write=t.stores.finance.setJSON;let conflict=true;
 t.stores.finance.setJSON=async(k,data,options)=>{if(conflict&&k.startsWith('web-orders-')){conflict=false;await write(k,{orders:[],version:randomUUID()});return {modified:false};}return write(k,data,options);};
 const body=t.body(),r=await t.req('orders','POST',body);assert.equal(r.status,201,await r.text());assert.equal((await catalog(t)).products[0].stockReservedQuantity,2);
 assert.equal((await t.stores.catalog.get('catalog')).inventoryPending,undefined);
});
test('concurrent confirmations of a reserved order release its hold and consume physical stock once',async()=>{
 const t=await harness();await reserve(t);const body=t.body();await t.req('orders','POST',body);
 const responses=await Promise.all([confirm(t,body.requestId),confirm(t,body.requestId)]);assert.ok(responses.some(r=>r.status===200));for(const r of responses)assert.ok([200,409].includes(r.status),await r.text());
 assert.equal((await confirm(t,body.requestId)).status,200);const c=await catalog(t);assert.equal(c.products[0].stockQuantity,8);assert.equal(c.products[0].stockReservedQuantity,0);
});

async function storedOrder(t,id){return (await t.stores.finance.get('web-orders-'+t.month)).orders.find(o=>o.id===id);}
const revision=o=>o.revision||o.fingerprint||o.createdAt;
async function editBody(t,row,items,patch={}){return {id:row.id,action:'edit',editId:randomUUID(),revision:revision(row),catalogVersion:(await catalog(t)).version,reviewed:true,items,...patch};}
async function updateOrder(t,body){return t.req('admin/orders?month='+t.month,'POST',body,t.cookie);}
async function confirmUpdated(t,row){return t.req('admin/orders?month='+t.month,'POST',{id:row.id,action:'confirm',revision:revision(row),paid:true,method:'cash',date:t.today},t.cookie);}
test('editing a weighted order supports exact grams, adds products and updates one reservation before the sale',async()=>{
 const t=await harness(),raw=await t.stores.catalog.get('catalog');raw.products=validateProducts([{...t.product,id:'harina',name:'Harina',barcode:'',basis:'weight',baseGrams:100,min:50,step:50,priceCents:100000,stockQuantity:1000,stockUnit:'g'},{...t.product,id:'sal',name:'Sal',barcode:'',priceCents:25000,stockQuantity:5}]);raw.stockPools=reconcileStockPools({},raw.products);raw.settings.reserveOrderStock=true;await t.stores.catalog.setJSON('catalog',raw);
 const original={...t.body(),items:[{id:'harina',quantity:200}]};assert.equal((await t.req('orders','POST',original)).status,201);const old=await storedOrder(t,original.requestId);
 const body=await editBody(t,old,[{productId:'harina',quantity:237},{productId:'sal',quantity:1}],{notes:'Peso real de preparación'}),r=await updateOrder(t,body);assert.equal(r.status,200,await r.clone().text());const row=(await r.json()).order;
 assert.equal(row.reference,old.reference);assert.equal(row.quote.totalCents,262000);assert.equal(row.quote.lines[0].quantityText,'237 g');assert.equal(row.history[0].quote.lines[0].quantity,200);assert.equal(row.revisionNumber,1);
 const c=await catalog(t);assert.equal(c.products[0].stockQuantity,1000);assert.equal(c.products[0].stockReservedQuantity,237);assert.equal(c.products[1].stockReservedQuantity,1);
 const state=await(await t.req('admin/finance?year='+t.today.slice(0,4),'GET',undefined,t.cookie)).json();assert.equal(state.entries.length,0);
 const retry=await(await t.req('orders','POST',original)).json();assert.equal(retry.quote.totalCents,262000);assert.ok(decodeURIComponent(retry.whatsappUrl).includes('237 g'));
 assert.equal((await confirm(t,row.id)).status,409);const done=await confirmUpdated(t,row);assert.equal(done.status,200,await done.clone().text());const sale=(await done.json()).sale;assert.equal(sale.amountCents,262000);assert.equal(sale.items[0].quantity,237);
 assert.equal((await catalog(t)).products[0].stockQuantity,763);assert.equal((await catalog(t)).products[0].stockReservedQuantity,0);
 assert.equal((await updateOrder(t,{...body,editId:randomUUID(),revision:revision(row)})).status,409);assert.equal((await updateOrder(t,body)).status,409);
 const receipt=await t.req('admin/orders?month='+t.month,'POST',{id:row.id,action:'receipt'},t.cookie);assert.equal(receipt.status,200);assert.equal((await receipt.json()).sale.amountCents,262000);
});
test('editing can remove a sold-out or deleted item and replace it without creating another order',async()=>{
 const t=await harness(),original=t.body();await t.req('orders','POST',original);const old=await storedOrder(t,original.requestId),raw=await t.stores.catalog.get('catalog');raw.products=validateProducts([{...t.product,id:'reemplazo',name:'Otro producto',barcode:'',stockQuantity:3}]);raw.stockPools=reconcileStockPools({},raw.products);await t.stores.catalog.setJSON('catalog',raw);
 const r=await updateOrder(t,await editBody(t,old,[{productId:'reemplazo',quantity:1}]));assert.equal(r.status,200,await r.clone().text());const row=(await r.json()).order;assert.equal(row.quote.lines.length,1);assert.equal(row.quote.lines[0].id,'reemplazo');assert.equal(row.quote.customer,old.quote.customer);assert.equal(row.quote.delivery.name,old.quote.delivery.name);
 assert.equal((await confirmUpdated(t,row)).status,200);assert.equal((await t.stores.finance.get('web-orders-'+t.month)).orders.length,1);
});
test('reservation edits reuse their own hold, release reductions and preserve other orders',async()=>{
 const t=await harness();await reserve(t);const a=t.body(),b=t.body();await t.req('orders','POST',a);await t.req('orders','POST',b);const old=await storedOrder(t,a.requestId);
 const fail=await updateOrder(t,await editBody(t,old,[{productId:'taza',quantity:9}]));assert.equal(fail.status,400);assert.equal((await catalog(t)).products[0].stockReservedQuantity,4);
 const r=await updateOrder(t,await editBody(t,old,[{productId:'taza',quantity:1}]));assert.equal(r.status,200);assert.equal((await catalog(t)).products[0].stockReservedQuantity,3);assert.equal((await catalog(t)).products[0].stockQuantity,10);
});
test('the server ignores client prices, requires reviewed totals and refuses invalid or empty edits',async()=>{
 const t=await harness(),initial=t.body();await t.req('orders','POST',initial);const old=await storedOrder(t,initial.requestId);
 for(const items of [[],[{productId:'taza',quantity:0}],[{productId:'taza',quantity:1.5}],[{productId:'taza',quantity:1},{productId:'taza',quantity:1}],[{productId:'taza',quantity:1,manual:true}]])assert.equal((await updateOrder(t,await editBody(t,old,items))).status,400);
 assert.equal((await updateOrder(t,await editBody(t,old,[{productId:'taza',quantity:1}],{reviewed:false}))).status,400);
 const r=await updateOrder(t,await editBody(t,old,[{productId:'taza',quantity:1,priceCents:1,totalCents:1}]));assert.equal(r.status,200);assert.equal((await r.json()).order.quote.totalCents,125000);
});
test('stale editors and old confirmation screens cannot overwrite or confirm a revised order',async()=>{
 const t=await harness(),initial=t.body();await t.req('orders','POST',initial);const old=await storedOrder(t,initial.requestId),body=await editBody(t,old,[{productId:'taza',quantity:3}]);const r=await updateOrder(t,body);assert.equal(r.status,200);const row=(await r.json()).order;
 assert.equal((await updateOrder(t,{...body,editId:randomUUID(),items:[{productId:'taza',quantity:4}]})).status,409);
 assert.equal((await confirmUpdated(t,old)).status,409);assert.equal((await confirmUpdated(t,row)).status,200);
});
test('concurrent edits save one revision with matching stock and do not silently overwrite each other',async()=>{
 const t=await harness();await reserve(t);const initial=t.body();await t.req('orders','POST',initial);const old=await storedOrder(t,initial.requestId),a=await editBody(t,old,[{productId:'taza',quantity:3}]),b=await editBody(t,old,[{productId:'taza',quantity:4}]);
 const results=await Promise.all([updateOrder(t,a),updateOrder(t,b)]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);const row=await storedOrder(t,old.id);assert.equal(row.history.length,1);assert.equal((await catalog(t)).products[0].stockReservedQuantity,row.quote.lines[0].quantity);assert.equal((await catalog(t)).products[0].stockQuantity,10);
});
test('an edit racing confirmation cannot change the quote after the sale starts',async()=>{
 const t=await harness();await reserve(t);const initial=t.body();await t.req('orders','POST',initial);const old=await storedOrder(t,initial.requestId),body=await editBody(t,old,[{productId:'taza',quantity:3}]);
 const responses=await Promise.all([updateOrder(t,body),confirmUpdated(t,old)]);for(const r of responses)assert.ok([200,409].includes(r.status),await r.text());let row=await storedOrder(t,old.id);if(row.status!=='confirmed')assert.equal((await confirmUpdated(t,row)).status,200);row=await storedOrder(t,old.id);
 const state=await(await t.req('admin/finance?year='+t.today.slice(0,4),'GET',undefined,t.cookie)).json();assert.equal(state.entries.length,1);assert.equal(state.entries[0].amountCents,row.quote.totalCents);assert.equal((await catalog(t)).products[0].stockQuantity,10-row.quote.lines[0].quantity);
});
test('lost edit writes recover idempotently without duplicating holds or revision history',async()=>{
 const t=await harness();await reserve(t);const initial=t.body();await t.req('orders','POST',initial);const old=await storedOrder(t,initial.requestId),body=await editBody(t,old,[{productId:'taza',quantity:4}]),write=t.stores.finance.setJSON;let fail=true;
 t.stores.finance.setJSON=async(k,data,...rest)=>{if(fail&&k.startsWith('web-orders-')&&data.orders?.some(o=>o.lastEdit))throw Error('edit write interrupted');return write(k,data,...rest);};assert.equal((await updateOrder(t,body)).status,503);fail=false;
 for(let i=0;i<2;i++)assert.equal((await updateOrder(t,body)).status,200);const row=await storedOrder(t,old.id);assert.equal(row.history.length,1);assert.equal(row.revisionNumber,1);assert.equal((await catalog(t)).products[0].stockReservedQuantity,4);assert.equal((await catalog(t)).products[0].stockQuantity,10);
 assert.equal((await updateOrder(t,{...body,items:[{productId:'taza',quantity:5}]})).status,409);
});
test('actualizar el catálogo conserva precios anteriores y rechazar bloquea nuevas ediciones',async()=>{
 const t=await harness(),initial=t.body();await t.req('orders','POST',initial);const old=await storedOrder(t,initial.requestId),body=await editBody(t,old,[{productId:'taza',quantity:3}]);const raw=await t.stores.catalog.get('catalog');raw.products[0].priceCents=150000;raw.version='new-prices';await t.stores.catalog.setJSON('catalog',raw);
 assert.equal((await updateOrder(t,body)).status,409);const r=await updateOrder(t,{...body,catalogVersion:'new-prices'});assert.equal(r.status,200);assert.equal((await r.json()).order.quote.totalCents,375000);
 await t.req('admin/orders?month='+t.month,'POST',{id:old.id,action:'reject'},t.cookie);assert.equal((await updateOrder(t,{...body,editId:randomUUID(),catalogVersion:'new-prices'})).status,409);
});
test('edit endpoints remain private and unavailable before an order exists',async()=>{
 const t=await harness(),initial=t.body();await t.req('orders','POST',initial);const old=await storedOrder(t,initial.requestId),body=await editBody(t,old,[{productId:'taza',quantity:1}]);assert.equal((await t.req('admin/orders?month='+t.month,'POST',body)).status,401);assert.equal((await updateOrder(t,{...body,id:randomUUID()})).status,404);
});

test('agregar un artículo tras un aumento conserva los precios previos y usa el vigente para el nuevo artículo',async()=>{
 const t=await harness(),initial=t.body();await reserve(t);await t.req('orders','POST',initial);const old=await storedOrder(t,initial.requestId),raw=await t.stores.catalog.get('catalog');raw.products[0].priceCents=200000;raw.products.push({...t.product,id:'nuevo',barcode:'',name:'Nuevo',priceCents:80000});raw.stockPools=reconcileStockPools(raw.stockPools,raw.products);raw.version='new';await t.stores.catalog.setJSON('catalog',raw);
 const response=await updateOrder(t,await editBody(t,old,[{productId:'taza',quantity:3},{productId:'nuevo',quantity:1}],{discount:{source:'manual',type:'percent',value:1000}}));assert.equal(response.status,200,await response.clone().text());const row=(await response.json()).order;assert.equal(row.quote.subtotalCents,455000);assert.equal(row.quote.lines[0].priceCents,125000);assert.equal(row.quote.lines[1].priceCents,80000);assert.equal(row.quote.discount.amountCents,45500);assert.equal(row.quote.totalCents,409500);
 const done=await confirmUpdated(t,row);assert.equal(done.status,200,await done.clone().text());assert.equal((await done.json()).sale.amountCents,409500);assert.equal((await catalog(t)).products[0].stockQuantity,7);
});
test('los descuentos fijos del pedido y su PDF manual no reclaman uso de un cupón',async()=>{
 const t=await harness(),initial=t.body();await t.req('orders','POST',initial);const old=await storedOrder(t,initial.requestId);const r=await updateOrder(t,await editBody(t,old,[{productId:'taza',quantity:2}],{discount:{source:'manual',type:'fixed',value:2300}}));assert.equal(r.status,200);const row=(await r.json()).order;assert.equal(row.quote.totalCents,247700);const data=orderReceiptData(row,defaultSettings);assert.equal(data.lines.at(-1).totalCents,-2300);assert.match(data.lines.at(-1).name,/Descuento/);assert.equal((await confirmUpdated(t,row)).status,200);
});
