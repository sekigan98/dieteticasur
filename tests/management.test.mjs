import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createHandler} from '../netlify/functions/sur-api.mjs';
import {emptyFinance,financeReport,entryTotals,applyFinanceCommand} from '../lib/finance.mjs';
import {drawerBalance} from '../lib/management.mjs';
import {reconcileStockPools} from '../lib/stock.mjs';
import {validateProducts,defaultSettings} from '../lib/catalog.mjs';
import {productSalesReport} from '../lib/sales.mjs';
import {receiptData} from '../lib/receipt.mjs';
import {queueSale,queuedSales} from '../lib/offline-sales.mjs';
process.env.ADMIN_PASSWORD='prueba-de-gestion-local-solamente';process.env.ADMIN_SESSION_SECRET='g'.repeat(64);
function memory(){const rows=new Map();return{async get(k){return structuredClone(rows.get(k)?.data||null);},async getWithMetadata(k){return structuredClone(rows.get(k)||null);},async setJSON(k,data,options={}){const prior=rows.get(k);if(options.onlyIfNew&&prior||options.onlyIfMatch&&prior?.etag!==options.onlyIfMatch)return{modified:false};rows.set(k,{data:structuredClone(data),etag:randomUUID()});return{modified:true};}};}
async function harness(){
 const stores={finance:memory(),catalog:memory(),security:memory(),fiscal:memory(),images:memory()},handler=createHandler(()=>stores,async()=>{});
 const products=validateProducts([{id:'harina',name:'Harina',category:'Almacén',basis:'weight',baseGrams:100,priceCents:100000,min:1,step:1,active:true,stockMode:'shared',stockUnit:'g',stockQuantity:2000,stockUnits:1,description:'',image:''}]);
 await stores.catalog.setJSON('catalog',{products,settings:{...defaultSettings},published:true,version:'products',stockPools:reconcileStockPools({},products)});
 let cookie='';const request=(path,method='GET',body,auth=true,headers={})=>handler(new Request('https://sur.test/api/'+path,{method,headers:{origin:'https://sur.test','content-type':'application/json',...(auth&&cookie?{cookie}:{}),...headers},...(body?{body:JSON.stringify(body)}:{})}),{ip:'management-test'});
 cookie=(await request('session','POST',{password:process.env.ADMIN_PASSWORD})).headers.get('set-cookie').split(';')[0];
 const state=async(year=2026)=>(await request('admin/finance?year='+year)).json();
 const raw=async(cmd,year=2026,base)=>{base||=await state(year);return request('admin/finance?year='+year,'POST',{operationId:randomUUID(),version:base.version,generation:base.generation,resetMarker:base.resetMarker||'legacy',...cmd});};
 const command=async(cmd,year=2026)=>{const r=await raw(cmd,year);assert.equal(r.status,200,await r.clone().text());return r.json();};
 const contact=async(kind,name)=>{const r=await request('admin/directory','POST',{kind,contact:{name,phone:kind==='customers'?'2231234567':'2237654321'}});assert.equal(r.status,200);return(await r.json()).contact;};
 const supplier=await contact('suppliers','Proveedor Sur'),customer=await contact('customers','Cliente Sur');
 const sale=(id='sale')=>({id,kind:'sale',date:'2026-12-25',title:'Venta',category:'Ventas',saleScope:'single',items:[{productId:'harina',quantity:200}],payments:[{method:'cash',grossCents:200000}]});
 return{stores,request,state,raw,command,supplier,customer,sale};
}
test('compras reciben stock y costos sin publicar proveedores, y el gasto aparece solo al pagar',async()=>{
 const t=await harness();assert.equal((await t.request('admin/directory','GET',undefined,false)).status,401);
 let s=await t.command({action:'purchase',purchase:{id:'purchase',supplierId:t.supplier.id,date:'2026-12-25',lines:[{productId:'harina',quantity:1000,totalCents:350000}]},paid:false});
 assert.equal(s.purchases.length,1);assert.equal(s.entries.length,0);assert.equal((await t.stores.catalog.get('catalog')).stockPools['["harina",""]'].quantity,3000);
 assert.equal((await t.stores.catalog.get('catalog')).purchaseCosts['["harina",""]'].unitCostCents,35000);
 const pub=await(await t.request('catalog')).json();assert.equal(pub.purchaseCosts,undefined);assert.equal(pub.customers,undefined);assert.equal(pub.suppliers,undefined);
 s=await t.command({action:'payPurchase',id:'purchase',date:'2026-12-25',paymentMethod:'cash'});assert.equal(s.entries[0].amountCents,350000);assert.equal(s.entries[0].sourceType,'purchase');
 assert.equal((await t.stores.catalog.get('catalog')).stockPools['["harina",""]'].quantity,3000);
 assert.equal((await t.raw({action:'voidEntry',id:s.entries[0].id,baseEntry:s.entries[0]})).status,400);
 assert.equal((await t.raw({action:'payPurchase',id:'purchase',paymentMethod:'cash'})).status,400);
});
test('recepción pagada y reintentos con la misma operación crean un solo gasto y una sola entrada de stock',async()=>{
 const t=await harness(),base=await t.state(),cmd={action:'purchase',operationId:'once',purchase:{id:'once',supplierId:t.supplier.id,date:'2026-12-25',lines:[{productId:'harina',quantity:500,totalCents:100000}]},paid:true,paymentMethod:'cash'};
 for(let i=0;i<2;i++)assert.equal((await t.raw(cmd,2026,base)).status,200);
 const s=await t.state();assert.equal(s.entries.length,1);assert.equal(s.purchases.length,1);assert.equal((await t.stores.catalog.get('catalog')).stockPools['["harina",""]'].quantity,2500);
 assert.equal((await t.raw({...cmd,purchase:{...cmd.purchase,notes:'alterado'}},2026,base)).status,409);
});
test('compras concurrentes se acumulan y una interrupción termina la compra sin duplicar stock',async()=>{
 const t=await harness(),base=await t.state(),cmd=n=>({action:'purchase',purchase:{id:'p'+n,supplierId:t.supplier.id,date:'2026-12-25',lines:[{productId:'harina',quantity:100,totalCents:50000}]},paid:false});
 const results=await Promise.all([t.raw(cmd(1),2026,base),t.raw(cmd(2),2026,base)]);for(const r of results)assert.equal(r.status,200,await r.clone().text());
 assert.equal((await t.stores.catalog.get('catalog')).stockPools['["harina",""]'].quantity,2200);
 const write=t.stores.finance.setJSON;let fail=true;t.stores.finance.setJSON=async(k,...args)=>{if(fail&&k==='year-2026')throw Error('interrupted');return write(k,...args);};
 const op={...cmd(3),operationId:'durable-purchase'};assert.equal((await t.raw(op)).status,503);fail=false;assert.equal((await t.raw(op,2026,base)).status,200);assert.equal((await t.state()).purchases.length,3);assert.equal((await t.stores.catalog.get('catalog')).stockPools['["harina",""]'].quantity,2300);
});
test('un fiado descuenta stock una vez, sus cobros parciales suman ingresos sin duplicar ventas ni ranking',async()=>{
 const t=await harness();let s=await t.command({action:'createAccount',entry:{...t.sale('fiado'),customerId:t.customer.id,payments:[]}});
 assert.equal(s.accounts[0].totalCents,200000);assert.equal(s.entries[0].credit,true);assert.equal(financeReport(s,'all').netCents,0);assert.equal(productSalesReport(s).rows[0].quantity,200);
 assert.equal((await t.stores.catalog.get('catalog')).stockPools['["harina",""]'].quantity,1800);
 s=await t.command({action:'collectAccount',id:'fiado',receiptId:'partial',date:'2026-12-25',amountCents:50000,payments:[{method:'cash',grossCents:50000}]});assert.equal(financeReport(s,'all').netCents,50000);assert.equal(s.accounts[0].status,'open');
 assert.equal((await t.raw({action:'collectAccount',id:'fiado',receiptId:'too-much',date:'2026-12-25',amountCents:200000,payments:[{method:'cash',grossCents:200000}]})).status,400);
 s=await t.command({action:'collectAccount',id:'fiado',receiptId:'rest',date:'2026-12-25',amountCents:150000,payments:[{method:'cash',grossCents:150000}]});assert.equal(s.accounts[0].status,'paid');assert.equal(financeReport(s,'all').netCents,200000);assert.equal(productSalesReport(s).rows[0].quantity,200);
 assert.equal((await t.stores.catalog.get('catalog')).stockPools['["harina",""]'].quantity,1800);
 assert.equal((await t.raw({action:'voidEntry',id:'fiado',baseEntry:s.entries[0]})).status,400);
});
test('anular un fiado sin cobros devuelve existencias; no permite anularlo después de cobrar',async()=>{
 const t=await harness();await t.command({action:'createAccount',entry:{...t.sale('void'),customerId:t.customer.id,payments:[]}});const s=await t.command({action:'voidAccount',id:'void',confirmation:'ANULAR'});assert.equal(s.accounts[0].status,'void');assert.equal((await t.stores.catalog.get('catalog')).stockPools['["harina",""]'].quantity,2000);
});
test('el cobro de un fiado de un año anterior queda en el año real y se recupera si se corta la escritura entre años',async()=>{
 const t=await harness();await t.command({action:'createAccount',entry:{...t.sale('prior'),customerId:t.customer.id,payments:[]}});
 const write=t.stores.finance.setJSON;let fail=true;t.stores.finance.setJSON=async(k,...args)=>{if(fail&&k==='year-2027')throw Error('second year interrupted');return write(k,...args);};
 const base=await t.state(2027),cmd={action:'collectAccount',sourceYear:2026,id:'prior',receiptId:'next-year',date:'2027-01-02',amountCents:200000,payments:[{method:'cash',grossCents:200000}],operationId:'next-year-op'};
 assert.equal((await t.raw(cmd,2027,base)).status,503);fail=false;assert.equal((await t.raw(cmd,2027,base)).status,200);
 assert.equal(financeReport(await t.state(2026),'all').netCents,0);const s=await t.state(2027);assert.equal(financeReport(s,'all').netCents,200000);assert.equal(s.entries.length,1);assert.equal(s.accounts.length,0);assert.equal((await t.state(2026)).accounts[0].status,'paid');
});
test('caja desactivada por defecto, efectivo combinado exacto, control de recuento y cierre inmutable',async()=>{
 const t=await harness();assert.equal((await t.raw({action:'openDrawer',id:'drawer',date:'2026-12-25',openingCents:100000})).status,400);
 let s=await t.state();s=await t.command({action:'settings',settings:{...s.settings,cashEnabled:true}});s=await t.command({action:'openDrawer',id:'drawer',date:'2026-12-25',openingCents:100000});
 s=await t.command({action:'saveEntry',entry:{...t.sale(),payments:[{method:'cash',grossCents:50000},{method:'transfer',grossCents:150000}]},baseEntry:null});
 s=await t.command({action:'saveEntry',entry:{id:'expense',kind:'expense',date:'2026-12-25',title:'Gasto',category:'Otros gastos',amountCents:20000,paymentMethod:'cash'},baseEntry:null});
 const balance=drawerBalance(s,s.drawers[0]);assert.equal(balance.expectedCents,130000);assert.equal(balance.entryCount,2);
 assert.equal((await t.raw({action:'closeDrawer',id:'drawer',countedCents:130000,expectedCents:120000})).status,400);
 s=await t.command({action:'closeDrawer',id:'drawer',countedCents:125000,expectedCents:130000});assert.equal(s.drawers[0].differenceCents,-5000);
 assert.equal((await t.raw({action:'saveEntry',entry:{...s.entries[0],customer:'alterado'},baseEntry:s.entries[0]})).status,400);
});
test('los respaldos conservan cuentas y compras vinculadas y rechazan quitar una cuenta que tiene venta',async()=>{
 const t=await harness();const s=await t.command({action:'createAccount',entry:{...t.sale('backup'),customerId:t.customer.id,payments:[]}});
 const restored=applyFinanceCommand(emptyFinance(2026),{action:'restore',data:s});assert.equal(restored.accounts[0].saleId,'backup');assert.equal(restored.entries[0].credit,true);
 assert.throws(()=>applyFinanceCommand(emptyFinance(2026),{action:'restore',data:{...s,accounts:[]}}),/relaciones/);
 assert.equal((await t.raw({action:'resetYear',confirmation:'BORRAR 2026'})).status,400);
});
test('la cola offline es durable, conserva el operationId y no acepta fiados ni cambiar datos con el mismo identificador',()=>{
 const map=new Map(),storage={get length(){return map.size;},key:i=>[...map.keys()][i],getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 const row={id:'offline',year:2026,createdAt:'2026-12-25T12:00:00Z',command:{action:'saveEntry',baseEntry:null,operationId:'offline',entry:{id:'local',kind:'sale',saleScope:'single'}},draft:{}};
 queueSale(storage,row);queueSale(storage,row);assert.equal(queuedSales(storage).length,1);assert.equal(queuedSales(storage)[0].command.operationId,'offline');assert.throws(()=>queueSale(storage,{...row,command:{...row.command,entry:{...row.command.entry,credit:true}}}),/individuales/);assert.throws(()=>queueSale(storage,{...row,command:{...row.command,entry:{...row.command.entry,customer:'otra'}}}),/otros datos/);
});
test('impresión exige sesión, vincula una vez, deduplica trabajos y una PC revocada no puede leer tickets',async()=>{
 const t=await harness();assert.equal((await t.request('admin/printing','GET',undefined,false)).status,401);
 let r=await t.request('admin/printing','POST',{action:'station',name:'PC principal',format:'58'});const pairing=await r.json();
 const pair=async()=>t.request('receipt-station/pair','POST',{code:pairing.code},false);const linked=await(await pair()).json();assert.match(linked.key,/^[a-f0-9]{64}$/);assert.equal((await pair()).status,404);
 await t.request('admin/printing','POST',{action:'settings',stationId:linked.id,auto:true});await t.command({action:'saveEntry',entry:t.sale('print'),baseEntry:null});
 for(let i=0;i<2;i++){r=await t.request('admin/printing','POST',{action:'enqueue',saleId:'print',year:2026,generation:'legacy'});assert.equal(r.status,200,await r.clone().text());}
 const poll=()=>t.request('receipt-station/poll','POST',{},false,{authorization:'Bearer '+linked.key});const job=(await(await poll()).json()).job;assert.equal(job.document.blocks[0].text,'DIETÉTICA SUR');assert.equal((await(await poll()).json()).job,null);
 r=await t.request('receipt-station/finish','POST',{id:job.id,lease:job.lease,status:'spooled'},false,{authorization:'Bearer '+linked.key});assert.equal(r.status,200);
 const data=await(await t.request('admin/printing')).json();assert.equal(data.jobs.length,1);assert.equal(data.jobs[0].status,'spooled');assert.equal(data.stations[0].keyHash,undefined);
 await t.request('admin/printing','POST',{action:'revoke',id:linked.id});assert.equal((await poll()).status,401);
});
test('un ticket reclamado que pierde confirmación queda incierto y nunca se reenvía automáticamente',async()=>{
 const t=await harness();const p=await(await t.request('admin/printing','POST',{action:'station',format:'80'})).json(),linked=await(await t.request('receipt-station/pair','POST',{code:p.code},false)).json();
 await t.request('admin/printing','POST',{action:'test',stationId:linked.id});const poll=()=>t.request('receipt-station/poll','POST',{},false,{authorization:'Bearer '+linked.key});const first=(await(await poll()).json()).job;assert.ok(first);
 const raw=await t.stores.security.get('sur-printing-v1');raw.jobs[0].leaseUntil=Date.now()-1;await t.stores.security.setJSON('sur-printing-v1',raw);assert.equal((await(await poll()).json()).job,null);assert.equal((await t.stores.security.get('sur-printing-v1')).jobs[0].status,'uncertain');
});

test('cobrar un fiado con comisión conserva el bruto, descuenta el costo financiero y genera recibo propio',async()=>{
 const t=await harness();let state=await t.state();state=await t.command({action:'settings',settings:{...state.settings,paymentMethods:[{id:'cash',name:'Efectivo',active:true,calculation:'sequential',charges:[]},{id:'pos',name:'Posnet',active:true,calculation:'sequential',charges:[{id:'fee',label:'Comisión',bps:100}]}]}});
 await t.command({action:'createAccount',entry:{...t.sale('with-fee'),customerId:t.customer.id,payments:[]}});state=await t.command({action:'collectAccount',id:'with-fee',receiptId:'fee-receipt',date:'2026-12-25',amountCents:200000,payments:[{method:'pos',grossCents:200000}]});const payment=state.entries.find(e=>e.id==='fee-receipt');assert.equal(payment.payments[0].feeCents,2000);assert.equal(entryTotals(payment).netCents,198000);assert.equal(financeReport(state,'all').feeCents,2000);assert.equal(financeReport(state,'all').netCents,198000);const receipt=receiptData(payment,defaultSettings);assert.equal(receipt.customer,'Cliente Sur');assert.equal(receipt.totalCents,200000);assert.equal(receipt.title,'Recibo de cobro de fiado');
});

test('un aumento durante la carga de un fiado pide revisar el precio antes de generar deuda',async()=>{
 const t=await harness(),raw=await t.stores.catalog.get('catalog');raw.products[0].priceCents=150000;await t.stores.catalog.setJSON('catalog',raw);const old={productId:'harina',name:'Harina',category:'Almacén',basis:'weight',baseGrams:100,priceCents:100000,quantity:200,totalCents:200000};const r=await t.raw({action:'createAccount',entry:{...t.sale('price-check'),items:[old],amountCents:200000,customerId:t.customer.id,payments:[]}});assert.equal(r.status,409);assert.equal((await r.json()).code,'SALE_PRICE_CHANGED');assert.equal((await t.state()).accounts.length,0);assert.equal((await t.stores.catalog.get('catalog')).stockPools['["harina",""]'].quantity,2000);
});
