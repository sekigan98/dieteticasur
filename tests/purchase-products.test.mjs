import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createHandler} from '../netlify/functions/sur-api.mjs';
import {validateProducts,defaultSettings,buildQuote} from '../lib/catalog.mjs';
import {purchaseOptions,searchPurchaseOptions} from '../lib/purchase-products.mjs';
import {reconcileStockPools} from '../lib/stock.mjs';
import {sellableOptions} from '../lib/product-options.mjs';

process.env.ADMIN_PASSWORD='compras-locales-de-prueba';process.env.ADMIN_SESSION_SECRET='purchase-fixture-'.repeat(6);
const product=(id='nuevo',extra={})=>({id,name:'Producto '+id,category:'Almacén',basis:'unit',priceCents:0,needsPrice:true,active:true,baseGrams:100,min:1,step:1,image:'',stockMode:'shared',stockQuantity:0,stockUnits:1,stockUnit:'unit',...extra});
function memory(){const rows=new Map();return{async get(k){return structuredClone(rows.get(k)?.data||null);},async getWithMetadata(k){return structuredClone(rows.get(k)||null);},async setJSON(k,data,options={}){const old=rows.get(k);if(options.onlyIfNew&&old||options.onlyIfMatch&&old?.etag!==options.onlyIfMatch)return{modified:false};rows.set(k,{data:structuredClone(data),etag:randomUUID()});return{modified:true};}};}
async function fixture(){
 const stores={catalog:memory(),finance:memory(),security:memory(),fiscal:memory(),images:memory()},handler=createHandler(()=>stores,async()=>{});
 const products=validateProducts([product('existente',{name:'Harina de almendras',basis:'weight',stockUnit:'g',stockQuantity:500,priceCents:120000,needsPrice:false})]);
 await stores.catalog.setJSON('catalog',{products,settings:{...defaultSettings},published:true,version:'catalog-fixture',stockPools:reconcileStockPools({},products)});
 let cookie='';const request=(path,method='GET',body,auth=true)=>handler(new Request('https://sur.test/api/'+path,{method,headers:{origin:'https://sur.test','content-type':'application/json',...(auth&&cookie?{cookie}:{})},...(body?{body:JSON.stringify(body)}:{})}),{ip:'purchase-products-fixture'});
 cookie=(await request('session','POST',{password:process.env.ADMIN_PASSWORD})).headers.get('set-cookie').split(';')[0];
 const state=async()=>(await request('admin/finance?year=2026')).json();
 const command=async input=>{const base=await state();return request('admin/finance?year=2026','POST',{operationId:randomUUID(),version:base.version,generation:base.generation,resetMarker:base.resetMarker||'legacy',...input});};
 const create=input=>request('admin/catalog','POST',{action:'addPurchaseProduct',product:input});
 const supplierResponse=await request('admin/directory','POST',{kind:'suppliers',contact:{name:'Proveedor de prueba'}}),supplier=(await supplierResponse.json()).contact;
 return{stores,request,state,command,create,supplier};
}

test('un producto sin precio solo se acepta marcado como pendiente y siempre queda fuera de ventas y pedidos',()=>{
 const [pending]=validateProducts([product()]);assert.equal(pending.priceCents,0);assert.equal(pending.needsPrice,true);assert.equal(pending.active,false);assert.deepEqual(sellableOptions(pending),[]);
 assert.throws(()=>validateProducts([product('invalido',{needsPrice:false})]),/Precio inválido/);
 assert.throws(()=>validateProducts([product('negativo',{priceCents:-1})]),/Precio inválido/);
 assert.throws(()=>buildQuote({products:[pending],settings:defaultSettings},{items:[{id:pending.id,quantity:1}],customer:'Cliente',fulfillment:'local'}));
 const [priced]=validateProducts([{...pending,priceCents:450000,active:true}]);assert.equal(priced.needsPrice,undefined);assert.equal(priced.active,true);
});
test('buscar en compras encuentra palabras y tildes y agrupa variantes que comparten stock',()=>{
 const shared=product('huevos',{name:'Huevos',priceCents:100000,needsPrice:false,variants:[{id:'docena',name:'Docena',active:true},{id:'maple',name:'Maple',active:true}]}),separate=product('snack',{name:'Snáck',stockMode:'separate',variants:[{id:'sal',name:'Con sal',basis:'unit',active:true,stockQuantity:0},{id:'dulce',name:'Dulce',basis:'unit',active:true,stockQuantity:0}]}),off=product('off',{stockMode:'off'});
 const options=purchaseOptions([shared,separate,off,product('harina',{name:'Harina de almendras',active:false})]);
 assert.equal(options.filter(o=>o.p.id==='huevos').length,1);assert.equal(options.filter(o=>o.p.id==='snack').length,2);assert.equal(options.filter(o=>o.p.id==='off').length,0);
 assert.equal(searchPurchaseOptions(options,'ALMÉNDRAS HArina')[0].p.id,'harina');assert.equal(searchPurchaseOptions(options,'snack sal')[0].v.id,'sal');assert.equal(searchPurchaseOptions(options,'   ').length,0);
});
test('alta desde compras sin precio persiste, no crea gastos ni stock y es idempotente',async()=>{
 const t=await fixture();const created=await t.create(product());assert.equal(created.status,201,await created.clone().text());
 const catalog=await created.json(),saved=catalog.products.find(p=>p.id==='nuevo');assert.equal(saved.needsPrice,true);assert.equal(saved.active,false);assert.equal(saved.stockQuantity,0);assert.equal((await t.state()).entries.length,0);
 assert.equal((await t.create(product())).status,200);assert.equal((await t.stores.catalog.get('catalog')).products.filter(p=>p.id==='nuevo').length,1);
 assert.equal((await(await t.request('catalog')).json()).products.some(p=>p.id==='nuevo'),false);
 assert.equal((await t.request('admin/catalog','POST',{action:'addPurchaseProduct',product:product('privado')},false)).status,401);
});
test('un producto pendiente recibe mercadería y genera el gasto solo al pagar, sin venderse a cero',async()=>{
 const t=await fixture();await t.create(product());const received=await t.command({action:'purchase',purchase:{id:'compra',supplierId:t.supplier.id,date:'2026-12-25',lines:[{productId:'nuevo',quantity:8,totalCents:300000}]},paid:false});assert.equal(received.status,200,await received.clone().text());
 assert.equal((await t.stores.catalog.get('catalog')).stockPools['["nuevo",""]'].quantity,8);assert.equal((await t.state()).entries.length,0);
 const paid=await t.command({action:'payPurchase',id:'compra',date:'2026-12-25',paymentMethod:'cash'});assert.equal(paid.status,200,await paid.clone().text());assert.equal((await t.state()).entries[0].amountCents,300000);
 const sale=await t.command({action:'saveEntry',baseEntry:null,entry:{id:'venta-pendiente',kind:'sale',date:'2026-12-25',title:'Venta',category:'Ventas',saleScope:'single',items:[{productId:'nuevo',quantity:1}],payments:[{method:'cash',grossCents:100000}]}});assert.equal(sale.status,400);
 assert.equal((await t.stores.catalog.get('catalog')).stockPools['["nuevo",""]'].quantity,8);
});
test('completar el precio conserva el stock recibido desde otro dispositivo y quita el aviso persistente',async()=>{
 const t=await fixture();await t.create(product());const base=await(await t.request('admin/catalog')).json();
 const received=await t.command({action:'purchase',purchase:{id:'compra',supplierId:t.supplier.id,date:'2026-12-25',lines:[{productId:'nuevo',quantity:8,totalCents:300000}]},paid:false});assert.equal(received.status,200);
 const edited={...base,baseCatalog:base,products:base.products.map(p=>p.id==='nuevo'?{...p,priceCents:65000,active:true}:p)};
 const result=await t.request('admin/catalog','PUT',edited);assert.equal(result.status,200,await result.clone().text());const saved=(await result.json()).products.find(p=>p.id==='nuevo');assert.equal(saved.stockQuantity,8);assert.equal(saved.needsPrice,undefined);assert.equal(saved.active,true);
 const visible=(await(await t.request('catalog')).json()).products.find(p=>p.id==='nuevo');assert.equal(visible.priceCents,65000);assert.equal(visible.stockQuantity,8);
});
test('alta con precio permite vender al precio público y mantiene el costo de compra separado',async()=>{
 const t=await fixture(),r=await t.create(product('precio',{priceCents:85000,needsPrice:false}));assert.equal(r.status,201);const saved=(await r.json()).products.find(p=>p.id==='precio');assert.equal(saved.needsPrice,undefined);assert.equal(saved.active,true);assert.equal(saved.priceCents,85000);
 const p=await t.command({action:'purchase',purchase:{id:'recibida',supplierId:t.supplier.id,date:'2026-12-25',lines:[{productId:'precio',quantity:4,totalCents:120000}]},paid:true,paymentMethod:'cash'});assert.equal(p.status,200,await p.clone().text());const raw=await t.stores.catalog.get('catalog');assert.equal(raw.purchaseCosts['["precio",""]'].unitCostCents,30000);assert.equal(raw.products.find(p=>p.id==='precio').priceCents,85000);
});
test('altas concurrentes no pisan otros productos y bloquean nombres duplicados o stock inicial accidental',async()=>{
 const t=await fixture();const [a,b]=await Promise.all([t.create(product('uno')),t.create(product('dos'))]);assert.equal(a.status,201);assert.equal(b.status,201);assert.equal((await t.stores.catalog.get('catalog')).products.length,3);
 assert.equal((await t.create(product('repetido',{name:'HArína de Almendras'}))).status,400);assert.equal((await t.create(product('con-stock',{stockQuantity:10}))).status,400);
 assert.equal((await t.stores.catalog.get('catalog')).products.length,3);
});
