import test from 'node:test';
import assert from 'node:assert/strict';
import {createHandler} from '../netlify/functions/sur-api.mjs';
import {normalizeSaleItems} from '../lib/sales.mjs';
import {mergeCatalogChanges,reviewCatalogChanges} from '../lib/concurrent-edits.mjs';
import {buildFiscalDraft,validCUIT} from '../lib/fiscal.mjs';
import {receiptData} from '../lib/receipt.mjs';
import {stockKey} from '../lib/stock.mjs';
process.env.ADMIN_PASSWORD='local-concurrency-tests';process.env.ADMIN_SESSION_SECRET='b'.repeat(64);
function memory(){const rows=new Map();return {async get(key){return structuredClone(rows.get(key)?.data??null);},async getWithMetadata(key){return structuredClone(rows.get(key)??null);},async setJSON(key,data,options={}){const previous=rows.get(key);if(options.onlyIfNew&&previous||options.onlyIfMatch&&previous?.etag!==options.onlyIfMatch)return {modified:false};rows.set(key,{data:structuredClone(data),etag:crypto.randomUUID()});return {modified:true};}};}
async function harness(overrides={}){
 const stores={catalog:memory(),finance:memory(),fiscal:memory(),security:memory(),images:memory()},handler=createHandler(()=>stores);let cookie;
 const call=(path,method='GET',body)=>handler(new Request('https://sur.test/api/'+path,{method,headers:{origin:'https://sur.test','content-type':'application/json',...(cookie?{cookie}:{})},...(body?{body:JSON.stringify(body)}:{})}),{ip:'concurrency-test'});
 const login=await call('session','POST',{password:process.env.ADMIN_PASSWORD});cookie=login.headers.get('set-cookie').split(';')[0];
 const catalog=await(await call('admin/catalog')).json(),product={id:'local-p',name:'Producto P',category:'Almacén',description:'Original',basis:'unit',baseGrams:100,min:1,step:1,priceCents:100000,active:true,featured:false,image:'',stockMode:'shared',stockUnit:'unit',stockQuantity:20,stockUnits:1,...overrides};
 const response=await call('admin/catalog','PUT',{...catalog,products:[product,{...product,id:'local-q',name:'Producto Q'}],published:true});assert.equal(response.status,200);
 const initial=await(await call('admin/finance?year=2026')).json();
 const sale=(id,extra={})=>({action:'saveEntry',operationId:'op-'+id,version:initial.version,generation:initial.generation,resetMarker:'legacy',baseEntry:null,entry:{id,kind:'sale',date:'2026-12-14',title:'Venta '+id,category:'Ventas',items:[{productId:'local-p',quantity:1}],payments:[{method:'cash',grossCents:100000}]},...extra});
 return {call,stores,sale,initial};
}
test('cuatro dispositivos confirman ventas con la misma versión inicial sin perder ingresos ni stock',async()=>{
 const t=await harness(),results=await Promise.all(['a','b','c','d'].map(id=>t.call('admin/finance?year=2026','POST',t.sale(id))));
 for(const result of results)assert.equal(result.status,200,JSON.stringify(await result.clone().json()));
 const finance=await(await t.call('admin/finance?year=2026')).json(),catalog=await(await t.call('admin/catalog')).json();
 assert.equal(finance.entries.length,4);assert.equal(finance.entries.reduce((sum,row)=>sum+row.amountCents,0),400000);assert.equal(catalog.products[0].stockQuantity,16);
});
test('un reintento simultáneo o posterior de la misma operación registra y descuenta una sola vez',async()=>{
 const t=await harness(),command=t.sale('retry');
 for(const result of await Promise.all([t.call('admin/finance?year=2026','POST',command),t.call('admin/finance?year=2026','POST',command)]))assert.equal(result.status,200,JSON.stringify(await result.clone().json()));
 assert.equal((await t.call('admin/finance?year=2026','POST',command)).status,200);
 assert.equal((await(await t.call('admin/finance?year=2026')).json()).entries.length,1);
 assert.equal((await(await t.call('admin/catalog')).json()).products[0].stockQuantity,19);
 assert.equal((await t.call('admin/finance?year=2026','POST',{...command,entry:{...command.entry,title:'Otro contenido'}})).status,409);
});
test('dos editores del mismo movimiento no se pisan y un borrador anterior al vaciado no reaparece',async()=>{
 const t=await harness(),saved=await(await t.call('admin/finance?year=2026','POST',t.sale('edit'))).json(),baseEntry=saved.entries[0];
 const command={...t.sale('edit'),version:saved.version,baseEntry,entry:{...baseEntry,title:'Primer editor'},operationId:'edit-1'};
 assert.equal((await t.call('admin/finance?year=2026','POST',command)).status,200);
 const conflict=await t.call('admin/finance?year=2026','POST',{...command,operationId:'edit-2',entry:{...baseEntry,title:'Segundo editor'}});
 assert.equal(conflict.status,409);assert.equal((await conflict.json()).code,'ENTRY_CONFLICT');
 const current=await(await t.call('admin/finance?year=2026')).json();assert.equal(current.entries[0].title,'Primer editor');
 assert.equal((await t.call('admin/finance?year=2026','POST',{action:'resetYear',version:current.version,generation:current.generation,confirmation:'BORRAR 2026'})).status,200);
 const old=await t.call('admin/finance?year=2026','POST',t.sale('stale'));assert.equal(old.status,409);assert.equal((await old.json()).code,'FINANCE_RESET');
});
test('ventas y cambios de catálogo simultáneos conservan el nuevo dato y el descuento real de stock',async()=>{
 const t=await harness(),base=await(await t.call('admin/catalog')).json();
 const edit={...base,baseCatalog:base,products:base.products.map(p=>p.id==='local-p'?{...p,description:'Nueva descripción'}:p)};
 const results=await Promise.all([t.call('admin/catalog','PUT',edit),t.call('admin/finance?year=2026','POST',t.sale('catalog-race'))]);
 for(const result of results)assert.equal(result.status,200,JSON.stringify(await result.clone().json()));
 const catalog=await(await t.call('admin/catalog')).json();assert.equal(catalog.products[0].description,'Nueva descripción');assert.equal(catalog.products[0].stockQuantity,19);
});
test('cambios independientes del mismo producto se combinan; precios incompatibles requieren revisión',async()=>{
 const t=await harness(),base=await(await t.call('admin/catalog')).json();
 const change=patch=>({...base,baseCatalog:base,products:base.products.map(p=>p.id==='local-p'?{...p,...patch}:p)});
 const results=await Promise.all([t.call('admin/catalog','PUT',change({name:'Nuevo nombre'})),t.call('admin/catalog','PUT',change({description:'Nueva descripción'}))]);
 for(const result of results)assert.equal(result.status,200,JSON.stringify(await result.clone().json()));
 let current=await(await t.call('admin/catalog')).json();assert.equal(current.products[0].name,'Nuevo nombre');assert.equal(current.products[0].description,'Nueva descripción');
 assert.equal((await t.call('admin/catalog','PUT',change({priceCents:120000}))).status,200);
 const conflict=await t.call('admin/catalog','PUT',change({priceCents:130000}));assert.equal(conflict.status,409);assert.equal((await conflict.json()).code,'CATALOG_CONFLICT');
 current=await(await t.call('admin/catalog')).json();assert.equal(current.products[0].priceCents,120000);
});
test('dos ventas por la última unidad no pueden dejar stock negativo aunque lleguen a la vez',async()=>{
 const t=await harness(),base=await(await t.call('admin/catalog')).json();await t.call('admin/catalog','PUT',{...base,baseCatalog:base,products:base.products.map(p=>({...p,stockQuantity:1}))});
 const results=await Promise.all([t.call('admin/finance?year=2026','POST',t.sale('last-a')),t.call('admin/finance?year=2026','POST',t.sale('last-b'))]);
 assert.deepEqual(results.map(r=>r.status).sort(),[200,400]);assert.equal((await(await t.call('admin/catalog')).json()).products[0].stockQuantity,0);assert.equal((await(await t.call('admin/finance?year=2026')).json()).entries.length,1);
});
test('un cambio de precio exige revisar el nuevo total y conserva todos los productos sin cobrar ni descontar',async()=>{
 const t=await harness(),base=await(await t.call('admin/catalog')).json(),command=t.sale('price-review');
 command.entry.items=normalizeSaleItems(command.entry.items,base.products);
 await t.call('admin/catalog','PUT',{...base,baseCatalog:base,products:base.products.map(p=>({...p,priceCents:120000}))});
 const result=await t.call('admin/finance?year=2026','POST',command),error=await result.json();assert.equal(result.status,409);assert.equal(error.code,'SALE_PRICE_CHANGED');assert.equal(error.details.totalCents,120000);assert.equal(error.details.items[0].quantity,1);
 assert.equal((await(await t.call('admin/finance?year=2026')).json()).entries.length,0);assert.equal((await(await t.call('admin/catalog')).json()).products[0].stockQuantity,20);
});
test('revisar un precio en conflicto conserva el stock que se vendió mientras se editaba',()=>{
 const base={products:[{id:'p',name:'Producto',priceCents:100000,stockQuantity:20}],settings:{},categories:[],published:true},local=structuredClone(base),remote=structuredClone(base);
 local.products[0].priceCents=120000;remote.products[0].priceCents=130000;remote.products[0].stockQuantity=17;
 assert.deepEqual(reviewCatalogChanges(base,local,remote),[{path:'Productos · Producto · precio',local:120000,remote:130000}]);
 const mine=mergeCatalogChanges(base,local,remote,{resolution:'local'}),theirs=mergeCatalogChanges(base,local,remote,{resolution:'remote'});
 assert.equal(mine.products[0].priceCents,120000);assert.equal(theirs.products[0].priceCents,130000);assert.equal(mine.products[0].stockQuantity,17);assert.equal(theirs.products[0].stockQuantity,17);assert.equal(base.products[0].stockQuantity,20);
});
test('la configuración se puede guardar después de ventas nuevas sin exigir recargar la página',async()=>{
 const t=await harness(),initial=t.initial;await t.call('admin/finance?year=2026','POST',t.sale('before-settings'));
 const result=await t.call('admin/finance?year=2026','POST',{action:'settings',version:initial.version,generation:initial.generation,resetMarker:'legacy',baseValue:initial.settings,settings:{...initial.settings,openingCents:12345}});
 assert.equal(result.status,200,JSON.stringify(await result.clone().json()));const current=await result.json();assert.equal(current.settings.openingCents,12345);assert.equal(current.entries.length,1);
});

test('el descuento manual recalcula el cobro, las comisiones, el ticket y la factura C identificada',async()=>{
 const t=await harness(),command=t.sale('rebaja');
 command.entry.discount={source:'manual',type:'percent',value:1250,amountCents:1,subtotalCents:1};
 command.entry.payments=[{method:'qr_posnet',grossCents:50000},{method:'cash',grossCents:37500}];
 const result=await t.call('admin/finance?year=2026','POST',command);
 assert.equal(result.status,200,await result.clone().text());
 const sale=(await result.json()).entries[0];
 assert.deepEqual(sale.discount,{source:'manual',type:'percent',value:1250,subtotalCents:100000,amountCents:12500});
 assert.equal(sale.amountCents,87500);
 assert.equal(sale.payments[0].feeCents,485);
 const document=Array.from({length:10},(_,i)=>'2012345678'+i).find(validCUIT);
 const buyer={name:'Comercio de prueba',address:'Domicilio de prueba',document,documentType:80,vatCondition:1};
 const draft=buildFiscalDraft(sale,buyer,{cuit:document,pointOfSale:8});
 assert.equal(draft.type,11);assert.deepEqual(draft.buyer,buyer);assert.equal(draft.totalCents,87500);
 assert.deepEqual(draft.lines.at(-1),{name:'Descuento manual',quantity:'12,5%',totalCents:-12500});
 assert.equal(receiptData(sale).lines.at(-1).totalCents,-12500);
 assert.equal((await t.call('admin/finance?year=2026','POST',command)).status,200);
 assert.equal((await(await t.call('admin/catalog')).json()).products[0].stockQuantity,19);
});

test('el descuento fijo en una venta sin productos conserva el subtotal y se puede quitar',async()=>{
 const t=await harness(),command=t.sale('rebaja-importe');
 command.entry.items=[];
 command.entry.discount={source:'manual',type:'fixed',value:4000,subtotalCents:100000};
 command.entry.payments=[{method:'cash',grossCents:97000}];
 const invalid=await t.call('admin/finance?year=2026','POST',command);
 assert.equal(invalid.status,400);
 command.entry.payments[0].grossCents=96000;
 const result=await t.call('admin/finance?year=2026','POST',command);
 assert.equal(result.status,200,await result.clone().text());
 const saved=await result.json(),sale=saved.entries[0];
 assert.equal(sale.amountCents,96000);
 assert.deepEqual(receiptData(sale).lines.map(line=>line.totalCents),[100000,-4000]);
 const restored=await t.call('admin/finance?year=2026','POST',{...command,operationId:'quitar-rebaja',version:saved.version,baseEntry:sale,entry:{...sale,discount:null,payments:[{method:'cash',grossCents:100000}]}});
 assert.equal(restored.status,200,await restored.clone().text());
 assert.equal((await restored.json()).entries[0].discount,undefined);
});

test('el recuento cambia gramos por unidades sin recrear el producto ni mezclar cantidades históricas',async()=>{
 const lot={id:'lote-inicial',code:'Inicial',variantId:'',quantity:1200,expiresOn:'',receivedOn:'',customFields:[]};
 const t=await harness({basis:'weight',stockUnit:'g',stockQuantity:1200,lotTracking:true,lots:[lot]});
 const grams=t.sale('venta-en-gramos');grams.entry.items[0].quantity=100;
 const saved=await(await t.call('admin/finance?year=2026','POST',grams)).json();
 assert.equal(saved.entries[0].stockEffects[0].consumed,100);
 const base=await(await t.call('admin/catalog')).json(),product=base.products[0];
 const stale=t.sale('venta-en-curso');
 stale.entry.items=normalizeSaleItems([{productId:product.id,quantity:100}],base.products);
 const converted={...product,basis:'unit',stockUnit:'unit',stockQuantity:8,stockRecount:{'':'unit'},lots:[{...lot,quantity:8}]};
 const change=await t.call('admin/catalog','PUT',{...base,baseCatalog:base,products:[converted,...base.products.slice(1)]});
 assert.equal(change.status,200,await change.clone().text());
 const after=(await change.json()).products[0];
 assert.equal(after.id,product.id);assert.equal(after.stockQuantity,8);assert.equal(after.stockRecount,undefined);
 const staleResult=await t.call('admin/finance?year=2026','POST',stale);
 assert.equal(staleResult.status,409);assert.equal((await staleResult.json()).code,'SALE_UNIT_CHANGED');
 const units=await t.call('admin/finance?year=2026','POST',t.sale('venta-en-unidades'));
 assert.equal(units.status,200,await units.clone().text());
 const state=await units.json();
 const undo=await t.call('admin/finance?year=2026','POST',{action:'voidEntry',id:grams.entry.id,baseEntry:saved.entries[0],version:state.version,generation:state.generation});
 assert.equal(undo.status,200,await undo.clone().text());
 const raw=await t.stores.catalog.get('catalog'),pool=raw.stockPools[stockKey(product.id)];
 assert.equal(pool.unit,'unit');assert.equal(pool.quantity,7);assert.equal(pool.lots[0].quantity,7);
 assert.equal(pool.archive[0].unit,'g');assert.equal(pool.archive[0].lots[0].quantity,1200);
});

test('un recuento en otra unidad pide revisión si la cantidad de origen cambió mientras se editaba',async()=>{
 const t=await harness({stockUnit:'g',stockUnits:100});
 const base=await(await t.call('admin/catalog')).json(),product=base.products[0];
 const restock=base.products.map(row=>({...row,stockQuantity:1000}));
 const before=await(await t.call('admin/catalog','PUT',{...base,baseCatalog:base,products:restock})).json();
 const command={...before,baseCatalog:before,products:[{...before.products[0],stockUnit:'unit',stockUnits:1,stockRecount:{'':'unit'}},...before.products.slice(1)]};
 const sale=await t.call('admin/finance?year=2026','POST',t.sale('venta-mientras-recuento'));
 assert.equal(sale.status,200,await sale.clone().text());
 const change=await t.call('admin/catalog','PUT',command);
 assert.equal(change.status,409);assert.equal((await change.json()).code,'CATALOG_CONFLICT');
 const current=(await(await t.call('admin/catalog')).json()).products.find(row=>row.id===product.id);
 assert.equal(current.stockUnit,'g');assert.equal(current.stockQuantity,900);
});
