import test from 'node:test';
import assert from 'node:assert/strict';
import {createHandler} from '../netlify/functions/sur-api.mjs';
import {stockKey,saleStockShortfalls} from '../lib/stock.mjs';
import {inventoryToday} from '../lib/inventory.mjs';
import {validateProducts} from '../lib/catalog.mjs';

process.env.ADMIN_PASSWORD='internal-stock-fixture-password';process.env.ADMIN_SESSION_SECRET='internal-stock-fixture-'.repeat(4);
const date=inventoryToday(),year=Number(date.slice(0,4));
const product=(extra={})=>({id:'bulk',name:'Harina de almendras',category:'Harinas',description:'',basis:'weight',baseGrams:100,min:1,step:1,priceCents:100000,active:true,image:'',stockMode:'shared',stockUnit:'g',stockQuantity:100,stockUnits:1,...extra});
function memory(){const rows=new Map();return{async get(key){return structuredClone(rows.get(key)?.data??null);},async getWithMetadata(key){return structuredClone(rows.get(key)??null);},async setJSON(key,data,options={}){const old=rows.get(key);if(options.onlyIfNew&&old||options.onlyIfMatch&&old?.etag!==options.onlyIfMatch)return{modified:false};const etag=crypto.randomUUID();rows.set(key,{data:structuredClone(data),etag,metadata:{}});return{modified:true,etag};}};}
async function fixture(products=[product()]){
 const stores={catalog:memory(),finance:memory(),fiscal:memory(),security:memory(),images:memory()},handler=createHandler(()=>stores);let cookie='';
 const call=(path,method='GET',body,admin=true)=>handler(new Request('https://sur.test/api/'+path,{method,headers:{origin:'https://sur.test','Content-Type':'application/json',...(admin?{cookie}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})}),{ip:'internal-fixture'});
 const login=await call('session','POST',{password:process.env.ADMIN_PASSWORD});cookie=login.headers.get('set-cookie').split(';')[0];
 const catalog=await(await call('admin/catalog')).json();const r=await call('admin/catalog','PUT',{...catalog,products,published:true});assert.equal(r.status,200,await r.text());
 const state=async()=>await(await call('admin/finance?year='+year)).json();
 const command=async(entry,extra={})=>{const current=await state();return call('admin/finance?year='+year,'POST',{action:'saveEntry',version:current.version,generation:current.generation,entry,...extra});};
 const sale=(id,quantity=200)=>({id,date,kind:'sale',title:'Venta interna',category:'Ventas',items:[{productId:products[0].id,quantity}],payments:[{method:'cash',grossCents:products[0].basis==='weight'?Math.round(products[0].priceCents*quantity/products[0].baseGrams):products[0].priceCents*quantity}]});
 const catalogNow=async()=>await(await call('admin/catalog')).json();
 return{stores,call,state,command,sale,catalogNow};
}

test('la venta interna puede completar stock no registrado, con saldo disponible cero y detalle auditable',async()=>{
 const t=await fixture();assert.equal((await t.command(t.sale('strict'))).status,400);
 const result=await t.command(t.sale('extra'),{allowStockShortfall:true});assert.equal(result.status,200,await result.clone().text());
 const entry=(await result.json()).entries.find(row=>row.id==='extra');assert.equal(entry.stockAdjustments.length,1);assert.equal(entry.stockAdjustments[0].quantity,100);assert.equal(entry.stockAdjustments[0].unit,'g');assert.equal(entry.stockAdjustments[0].reason,'internal-sale');
 assert.equal((await t.catalogNow()).products[0].stockQuantity,0);
 const publicCatalog=await(await t.call('catalog')).json();assert.equal(publicCatalog.products[0].stockAdjustments,undefined);
 const quote=await t.call('quote','POST',{catalogVersion:publicCatalog.version,customer:'Prueba',fulfillment:'local',items:[{id:'bulk',quantity:1}],allowStockShortfall:true},false);assert.equal(quote.status,400);
 const denied=await t.call('admin/finance?year='+year,'POST',{action:'saveEntry',entry:t.sale('unauthorized'),allowStockShortfall:true},false);assert.equal(denied.status,401);
});

test('el ajuste de una venta conserva todas las unidades reservadas para pedidos de otros clientes',async()=>{
 const t=await fixture([product({basis:'unit',stockUnit:'unit',stockQuantity:20})]);const raw=await t.stores.catalog.get('catalog');raw.stockReservations={held:{effects:[{key:stockKey('bulk'),quantity:8}]}};await t.stores.catalog.setJSON('catalog',raw);
 const result=await t.command(t.sale('reserved',30),{allowStockShortfall:true});assert.equal(result.status,200,await result.clone().text());const entry=(await result.json()).entries[0];assert.equal(entry.stockAdjustments[0].quantity,18);
 const current=await t.catalogNow();assert.equal(current.products[0].stockQuantity,8);assert.equal(current.products[0].stockReservedQuantity,8);assert.ok((await t.stores.catalog.get('catalog')).stockReservations.held);
});

test('las presentaciones de huevos suman el mismo stock antes de registrar la diferencia',async()=>{
 const variants=[{id:'docena',name:'Docena',basis:'unit',baseGrams:100,min:1,step:1,active:true,inheritPrice:false,priceCents:110000,stockUnits:12},{id:'maple',name:'Maple',basis:'unit',baseGrams:100,min:1,step:1,active:true,inheritPrice:false,priceCents:250000,stockUnits:30}];
 const t=await fixture([product({id:'eggs',name:'Huevos',basis:'unit',stockUnit:'unit',stockQuantity:20,variants})]);
 const entry={...t.sale('eggs-sale',1),items:[{productId:'eggs',variantId:'docena',quantity:1},{productId:'eggs',variantId:'maple',quantity:1}],payments:[{method:'cash',grossCents:360000}]};
 const r=await t.command(entry,{allowStockShortfall:true});assert.equal(r.status,200,await r.clone().text());assert.equal((await r.json()).entries[0].stockAdjustments[0].quantity,22);assert.equal((await t.catalogNow()).products[0].stockQuantity,0);
});

test('reintentar la misma operación no reconoce stock adicional ni registra un segundo cobro',async()=>{
 const t=await fixture([product({stockQuantity:0})]),current=await t.state();
 const body={action:'saveEntry',version:current.version,generation:current.generation,entry:t.sale('once'),operationId:'same-operation',allowStockShortfall:true};
 assert.equal((await t.call('admin/finance?year='+year,'POST',body)).status,200);assert.equal((await t.call('admin/finance?year='+year,'POST',body)).status,200);
 const next=await t.state();assert.equal(next.entries.length,1);assert.equal(next.entries[0].stockAdjustments.length,1);assert.equal(next.entries[0].stockAdjustments[0].quantity,200);assert.equal((await t.catalogNow()).products[0].stockQuantity,0);
});

test('los lotes vencidos no se consumen para cubrir el stock adicional y la anulación devuelve lo vendido',async()=>{
 const p=product({basis:'unit',stockUnit:'unit',stockQuantity:60,lotTracking:true,lots:[{id:'expired',code:'Vencido',quantity:50,expiresOn:'2020-01-01',receivedOn:'',variantId:'',customFields:[]},{id:'fresh',code:'Vigente',quantity:10,expiresOn:'2099-12-31',receivedOn:'',variantId:'',customFields:[]}]});
 const t=await fixture([p]);let r=await t.command(t.sale('lot-sale',30),{allowStockShortfall:true});assert.equal(r.status,200,await r.clone().text());let state=await r.json();
 let current=(await t.catalogNow()).products[0];assert.equal(current.stockQuantity,50);assert.equal(current.lots.find(row=>row.id==='expired').quantity,50);assert.equal(current.lots.find(row=>row.id==='fresh').quantity,0);assert.equal(state.entries[0].stockAdjustments[0].quantity,20);assert.equal(current.lots.length,3);assert.doesNotThrow(()=>validateProducts([current]));
 r=await t.call('admin/finance?year='+year,'POST',{action:'voidEntry',id:'lot-sale',version:state.version,generation:state.generation});assert.equal(r.status,200,await r.clone().text());current=(await t.catalogNow()).products[0];assert.equal(current.stockQuantity,80);assert.doesNotThrow(()=>validateProducts([current]));
});

test('un error de cobro no deja ajustes de stock y los consumos enviados por el navegador se ignoran',async()=>{
 const t=await fixture([product({stockQuantity:0})]);let r=await t.command({...t.sale('bad'),payments:[{method:'cash',grossCents:1}]},{allowStockShortfall:true});assert.equal(r.status,400);assert.equal((await t.catalogNow()).products[0].stockQuantity,0);assert.equal((await t.state()).entries.length,0);
 r=await t.command({...t.sale('safe'),stockAdjustments:[{quantity:999999999,reason:'forged'}]},{allowStockShortfall:true});assert.equal(r.status,200,await r.clone().text());const rows=(await r.json()).entries[0].stockAdjustments;assert.equal(rows.length,1);assert.equal(rows[0].quantity,200);assert.equal(rows[0].reason,'internal-sale');
});

test('la advertencia del editor compara solo la diferencia respecto de una venta ya registrada',()=>{
 const p=product({stockQuantity:20});assert.equal(saleStockShortfalls([{productId:'bulk',quantity:50}],[p],[{productId:'bulk',quantity:30}]).length,0);
 assert.equal(saleStockShortfalls([{productId:'bulk',quantity:51}],[p],[{productId:'bulk',quantity:30}])[0].quantity,1);
});

test('el respaldo conserva la diferencia reconocida y no acepta cantidades manipuladas en esa auditoría',async()=>{
 const {applyFinanceCommand,emptyFinance}=await import('../lib/finance.mjs');
 const t=await fixture([product({stockQuantity:0})]);const response=await t.command(t.sale('backup'),{allowStockShortfall:true});assert.equal(response.status,200);const state=await response.json();
 const restored=applyFinanceCommand(emptyFinance(year),{action:'restore',data:state});assert.deepEqual(restored.entries[0].stockAdjustments,state.entries[0].stockAdjustments);
 const changed=structuredClone(state);changed.entries[0].stockAdjustments[0].quantity=-1;assert.throws(()=>applyFinanceCommand(emptyFinance(year),{action:'restore',data:changed}),/ajuste de stock inválido/);
});
