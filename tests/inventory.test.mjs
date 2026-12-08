import test from 'node:test';
import assert from 'node:assert/strict';
import {inventoryToday,validDate,validateInventory,expiryRows,publicProducts} from '../lib/inventory.mjs';
import {validateProducts,defaultSettings} from '../lib/catalog.mjs';
import {stockKey,reconcileStockPools,applySaleStock,mirrorStocks,stockInfo} from '../lib/stock.mjs';
import {createHandler} from '../netlify/functions/sur-api.mjs';
import {sessionCookie} from '../lib/server/security.mjs';
const lot=(id,quantity,expiresOn)=>({id,code:id,variantId:'',quantity,expiresOn,receivedOn:'',customFields:[]});
const product=(patch={})=>({id:'p',name:'Almendras',category:'Frutos secos',basis:'weight',priceCents:10000,baseGrams:100,min:1,step:1,active:true,stockMode:'shared',stockUnit:'g',stockUnits:1,stockQuantity:1000,lotTracking:true,lots:[lot('early',300,'2099-01-01'),lot('late',700,'2099-02-01')],customFields:[{id:'supplier',label:'Proveedor',type:'text',value:'Privado'}],...patch});
const item=(quantity,variantId='')=>({productId:'p',variantId,quantity,name:'Almendras'});
const entry=(quantity,patch={})=>({id:'sale',date:'2098-01-01',kind:'sale',items:[item(quantity)],...patch});
function apply(catalog,old,next,action='saveEntry'){const result=applySaleStock(catalog,{entries:old?[old]:[]},{entries:[next]},{action,entry:next,id:next.id});return{catalog:{...catalog,stockPools:result.pools},entry:next,result};}
test('fechas de vencimiento usan Argentina y rechazan días inexistentes',()=>{
 assert.equal(inventoryToday(new Date('2026-12-08T01:30:00Z')),'2026-12-07');assert.equal(validDate('2026-02-30'),false);assert.equal(validDate('2028-02-29'),true);
});
test('vencimientos ordenan por cercanía, incluyen hoy y excluyen lotes agotados',()=>{
 const rows=expiryRows([product({lots:[lot('none',10,''),lot('soon',10,'2026-12-10'),lot('expired',10,'2026-12-01'),lot('today',10,'2026-12-07'),lot('empty',0,'2020-01-01')]})],{today:'2026-12-07',warningDays:7});
 assert.deepEqual(rows.map(r=>r.id),['expired','today','soon','none']);assert.deepEqual(rows.map(r=>r.status),['expired','soon','soon','undated']);
});
test('campos personalizados y lotes validan fechas, cantidades y suma del stock',()=>{
 assert.equal(validateProducts([product()])[0].customFields[0].value,'Privado');assert.throws(()=>validateInventory(product({stockQuantity:900})),/suma/);assert.throws(()=>validateInventory(product({lots:[lot('x',1000,'2026-02-30')]})),/fechas/);assert.throws(()=>validateInventory(product({customFields:[{id:'x',label:'Fecha',type:'date',value:'2026-99-99'}]})),/Fecha/);
});
test('FEFO descuenta varios lotes y conserva asignaciones al editar, anular y restaurar',()=>{
 let catalog={products:[product()],stockPools:reconcileStockPools({},[product()])};let current=apply(catalog,null,entry(400));catalog=current.catalog;
 assert.deepEqual(current.entry.stockEffects[0].lotAllocations.map(a=>[a.lotId,a.quantity]),[['early',300],['late',100]]);assert.equal(catalog.stockPools[stockKey('p')].quantity,600);
 let next=apply(catalog,current.entry,entry(200));assert.deepEqual(next.catalog.stockPools[stockKey('p')].lots.map(l=>l.quantity),[100,700]);assert.deepEqual(next.entry.stockEffects[0].lotAllocations.map(a=>[a.lotId,a.quantity]),[['early',200]]);
 let voided=apply(next.catalog,next.entry,{...next.entry,voided:true},'voidEntry');assert.equal(voided.catalog.stockPools[stockKey('p')].quantity,1000);assert.deepEqual(voided.catalog.stockPools[stockKey('p')].lots.map(l=>l.quantity),[300,700]);
 let restored=apply(voided.catalog,voided.entry,{...voided.entry,voided:false},'restoreEntry');assert.equal(restored.catalog.stockPools[stockKey('p')].quantity,800);assert.equal(restored.entry.stockEffects[0].lotAllocations[0].lotId,'early');
});
test('los vencidos no se consumen aunque haya stock físico; los lotes sin fecha van al final',()=>{
 const p=product({lots:[lot('expired',300,'2020-01-01'),lot('undated',400,''),lot('good',300,'2099-01-01')]});const catalog={products:[p],stockPools:reconcileStockPools({},[p])};
 const first=apply(catalog,null,entry(400));assert.deepEqual(first.entry.stockEffects[0].lotAllocations.map(a=>[a.lotId,a.quantity]),[['good',300],['undated',100]]);assert.throws(()=>apply(catalog,null,entry(800)),/vigentes/);assert.equal(stockInfo(mirrorStocks([p],catalog.stockPools)[0]).available,700);
});
test('editar solo la descripción conserva el lote original aunque ya esté vencido',()=>{
 const p=product({lots:[lot('sold',300,'2026-12-01'),lot('fresh',700,'2099-01-01')]});const first=apply({products:[p],stockPools:reconcileStockPools({},[p])},null,entry(200,{date:'2026-11-30'}));
 const next=apply(first.catalog,first.entry,{...first.entry,title:'Descripción corregida'});assert.deepEqual(next.entry.stockEffects[0].lotAllocations,first.entry.stockEffects[0].lotAllocations);assert.equal(next.result.changed,false);
});
test('stock compartido entre presentaciones asigna el mismo conjunto de lotes sin duplicarlo',()=>{
 const p=product({basis:'unit',stockUnit:'unit',stockQuantity:48,lots:[lot('old',12,'2099-01-01'),lot('new',36,'2099-02-01')],variants:[{id:'dozen',name:'Docena',stockUnits:12,basis:'unit'},{id:'half',name:'Media',stockUnits:6,basis:'unit'}]});const catalog={products:[p],stockPools:reconcileStockPools({},[p])};
 const sale=entry(0,{items:[item(1,'dozen'),item(1,'half')]});const next=apply(catalog,null,sale);assert.equal(next.catalog.stockPools[stockKey('p')].quantity,30);assert.equal(next.entry.stockEffects.reduce((n,e)=>n+e.consumed,0),18);
});
test('anular una venta anterior al control de lotes devuelve a un lote sin identificar',()=>{
 const p=product();const catalog={products:[p],stockPools:reconcileStockPools({},[p])};const old=entry(50,{stockEffects:[{key:stockKey('p'),itemKey:stockKey('p'),productId:'p',variantId:'',name:'Almendras',unit:'g',factor:1,baseline:0,quantity:50,consumed:50}]});
 const next=apply(catalog,old,{...old,voided:true},'voidEntry');const pool=next.catalog.stockPools[stockKey('p')];assert.equal(pool.quantity,1050);assert.equal(pool.lots.find(l=>l.id==='history-unassigned').quantity,50);
});
test('no permite eliminar lotes guardados ni desactivar su control para conservar trazabilidad',()=>{
 const p=product(),pools=reconcileStockPools({},[p]);assert.throws(()=>reconcileStockPools(pools,[product({lots:[lot('early',1000,'2099-01-01')]})]),/historial/);assert.throws(()=>reconcileStockPools(pools,[product({lotTracking:false})]),/lotes/);assert.throws(()=>reconcileStockPools(pools,[product({stockMode:'off'})]),/compartido y separado/);
});
test('la API pública no revela proveedores, fechas, códigos de lote ni bloqueos fiscales',async()=>{
 process.env.ADMIN_PASSWORD='clave-pruebas-inventario';process.env.ADMIN_SESSION_SECRET='s'.repeat(64);
 const p=product(),data={products:[p],settings:defaultSettings,version:'v',stockVersion:'s',published:true,stockPools:reconcileStockPools({},[p]),fiscalPending:{key:'private',saleId:'private',busyUntil:0}};
 const store={async get(){return structuredClone(data);},async getWithMetadata(){return{data:structuredClone(data),etag:'v'};}};const handler=createHandler(()=>({catalog:store}));
 const response=await handler(new Request('https://sur.test/api/catalog')),body=await response.json();assert.equal(response.status,200);assert.equal(body.fiscalPending,undefined);assert.equal(body.products[0].lots,undefined);assert.equal(body.products[0].customFields,undefined);assert.equal(body.products[0].stockSellableQuantity,1000);assert.equal(publicProducts([p])[0].lots,undefined);
 const request=new Request('https://sur.test/api/admin/catalog');const cookie=sessionCookie(request).split(';')[0];const admin=await handler(new Request(request,{headers:{cookie}}));assert.equal((await admin.json()).products[0].lots.length,2);
});
