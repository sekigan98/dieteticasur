import {buildFiscalDraft,anonymousConsumerFinal} from '../lib/fiscal.mjs';
import {fiscalSaleKey} from '../lib/server/fiscal-api.mjs';
import {normalizeEntry} from '../lib/finance.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createHandler} from '../netlify/functions/sur-api.mjs';
import {emptyFinance,financeReport,entryTotals,applyFinanceCommand} from '../lib/finance.mjs';
import {drawerBalance} from '../lib/management.mjs';
import {reconcileStockPools,applySaleStock} from '../lib/stock.mjs';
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
 s=await t.command({action:'payPurchase',id:'purchase',date:'2026-12-25',paymentMethod:'cash'});assert.equal(s.entries[0].amountCents,350000);assert.equal(s.entries[0].sourceType,'purchase');assert.equal(s.entries[0].title,t.supplier.name);assert.equal(s.entries[0].category,'Mercadería');assert.equal(financeReport(s,'all').expenseCents,350000);
 assert.equal((await t.stores.catalog.get('catalog')).stockPools['["harina",""]'].quantity,3000);
 assert.equal((await t.raw({action:'voidEntry',id:s.entries[0].id,baseEntry:s.entries[0]})).status,400);
 assert.equal((await t.raw({action:'payPurchase',id:'purchase',paymentMethod:'cash'})).status,400);
});
test('recepción pagada y reintentos con la misma operación crean un solo gasto y una sola entrada de stock',async()=>{
 const t=await harness(),base=await t.state(),cmd={action:'purchase',operationId:'once',purchase:{id:'once',supplierId:t.supplier.id,date:'2026-12-25',lines:[{productId:'harina',quantity:500,totalCents:100000}]},paid:true,paymentMethod:'cash'};
 for(let i=0;i<2;i++)assert.equal((await t.raw(cmd,2026,base)).status,200);
 const s=await t.state();assert.equal(s.entries.length,1);assert.equal(s.purchases.length,1);assert.equal(s.entries[0].title,t.supplier.name);assert.equal(s.entries[0].category,'Mercadería');assert.equal(financeReport(s,'all').expenseCents,100000);assert.equal((await t.stores.catalog.get('catalog')).stockPools['["harina",""]'].quantity,2500);
 assert.equal((await t.raw({...cmd,purchase:{...cmd.purchase,notes:'alterado'}},2026,base)).status,409);
});
test('los gastos manuales conservan proveedor o concepto como descripción libre sin crear otra compra ni modificar stock',async()=>{
 const t=await harness();assert.equal((await t.state()).entries.length,0);
 const merchandise={id:'manual-supplier',kind:'expense',date:'2026-12-25',title:'Distribuidora sin ficha',category:'Mercadería',amountCents:800000,paymentMethod:'cash'};
 let s=await t.command({action:'saveEntry',entry:merchandise,baseEntry:null});
 assert.equal(s.entries[0].title,merchandise.title);assert.equal(s.entries[0].category,'Mercadería');assert.equal(s.entries[0].sourceType,undefined);
 const rent={id:'manual-rent',kind:'expense',date:'2026-12-25',title:'Alquiler del local',category:'Alquiler',amountCents:300000,paymentMethod:'transfer'};
 s=await t.command({action:'saveEntry',entry:rent,baseEntry:null});
 assert.equal(s.entries.find(e=>e.id===rent.id).title,rent.title);assert.equal(s.entries.find(e=>e.id===rent.id).category,'Alquiler');
 assert.equal(s.entries.length,2);assert.equal(s.purchases.length,0);assert.equal(financeReport(s,'all').expenseCents,1100000);
 assert.equal((await t.stores.catalog.get('catalog')).stockPools['["harina",""]'].quantity,2000);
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
 assert.equal(s.accounts[0].totalCents,200000);assert.equal(s.entries.length,0);assert.equal(s.accounts[0].detail.items[0].quantity,200);assert.equal(financeReport(s,'all').netCents,0);assert.equal(productSalesReport(s).rows.length,0);
 assert.equal((await t.stores.catalog.get('catalog')).stockPools['["harina",""]'].quantity,1800);
 s=await t.command({action:'collectAccount',id:'fiado',receiptId:'partial',date:'2026-12-25',amountCents:50000,payments:[{method:'cash',grossCents:50000}]});assert.equal(financeReport(s,'all').netCents,50000);assert.equal(s.accounts[0].status,'open');assert.equal(s.entries.filter(e=>e.kind==='sale').length,0);
 assert.equal((await t.raw({action:'collectAccount',id:'fiado',receiptId:'too-much',date:'2026-12-25',amountCents:200000,payments:[{method:'cash',grossCents:200000}]})).status,400);
 s=await t.command({action:'collectAccount',id:'fiado',receiptId:'rest',date:'2026-12-25',amountCents:150000,payments:[{method:'cash',grossCents:150000}]});assert.equal(s.accounts[0].status,'paid');assert.equal(financeReport(s,'all').netCents,200000);assert.equal(productSalesReport(s).rows[0].quantity,200);
 assert.equal((await t.stores.catalog.get('catalog')).stockPools['["harina",""]'].quantity,1800);
 const sale=s.entries.find(e=>e.kind==='sale');assert.equal(sale.id,'rest');assert.equal(sale.amountCents,200000);assert.equal(sale.settlement.priorCents,50000);assert.equal(entryTotals(sale).grossCents,150000);assert.equal((await t.raw({action:'voidEntry',id:sale.id,baseEntry:sale})).status,400);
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
 const restored=applyFinanceCommand(emptyFinance(2026),{action:'restore',data:s});assert.equal(restored.accounts[0].id,'backup');assert.equal(restored.accounts[0].detail.credit,true);assert.equal(restored.entries.length,0);
 assert.throws(()=>applyFinanceCommand(emptyFinance(2026),{action:'restore',data:{...s,accounts:[{...s.accounts[0],totalCents:1}]}}),/relaciones/);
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
 await t.command({action:'createAccount',entry:{...t.sale('with-fee'),customerId:t.customer.id,payments:[]}});state=await t.command({action:'collectAccount',id:'with-fee',receiptId:'fee-receipt',date:'2026-12-25',amountCents:200000,payments:[{method:'pos',grossCents:200000}]});const payment=state.entries.find(e=>e.id==='fee-receipt');assert.equal(payment.payments[0].feeCents,2000);assert.equal(entryTotals(payment).netCents,198000);assert.equal(financeReport(state,'all').feeCents,2000);assert.equal(financeReport(state,'all').netCents,198000);const receipt=receiptData(payment,defaultSettings);assert.equal(receipt.customer,'Cliente Sur');assert.equal(receipt.totalCents,200000);assert.equal(receipt.title,'Comprobante de venta');assert.match(receipt.details.join(' '),/Fiado saldado/);
});

test('un aumento durante la carga de un fiado pide revisar el precio antes de generar deuda',async()=>{
 const t=await harness(),raw=await t.stores.catalog.get('catalog');raw.products[0].priceCents=150000;await t.stores.catalog.setJSON('catalog',raw);const old={productId:'harina',name:'Harina',category:'Almacén',basis:'weight',baseGrams:100,priceCents:100000,quantity:200,totalCents:200000};const r=await t.raw({action:'createAccount',entry:{...t.sale('price-check'),items:[old],amountCents:200000,customerId:t.customer.id,payments:[]}});assert.equal(r.status,409);assert.equal((await r.json()).code,'SALE_PRICE_CHANGED');assert.equal((await t.state()).accounts.length,0);assert.equal((await t.stores.catalog.get('catalog')).stockPools['["harina",""]'].quantity,2000);
});


test('un nombre y productos crean solamente deuda y stock entregado, sin venta ni factura pendiente',async()=>{
 const t=await harness();const entry={...t.sale('only-debt'),customer:'Cliente por nombre',customerId:undefined,customerPhone:'2231112222',payments:[]};const state=await t.command({action:'createAccount',entry});assert.equal(state.entries.length,0);assert.equal(state.accounts[0].customer,'Cliente por nombre');assert.equal(state.accounts[0].saleId,undefined);assert.equal(state.accounts[0].detail.items[0].name,'Harina');assert.equal((await(await t.request('admin/directory')).json()).customers.some(c=>c.name==='Cliente por nombre'),true);assert.throws(()=>buildFiscalDraft(state.accounts[0].detail,anonymousConsumerFinal(),{}),/fiado/i);assert.equal((await t.raw({action:'saveEntry',entry:{...t.sale('wrong-flow'),credit:true}})).status,400);
});
test('pagar el total crea una única venta facturable con precios originales y no descuenta stock otra vez',async()=>{
 const t=await harness();await t.command({action:'createAccount',entry:{...t.sale('debt'),customerId:t.customer.id,payments:[]}});const stock=(await t.stores.catalog.get('catalog')).stockPools['["harina",""]'].quantity;const raw=await t.stores.catalog.get('catalog');raw.products[0].priceCents=300000;await t.stores.catalog.setJSON('catalog',raw);const base=await t.state(),cmd={action:'collectAccount',id:'debt',receiptId:'paid-sale',date:'2026-12-26',amountCents:200000,payments:[{method:'cash',grossCents:200000}],operationId:'close-debt'};
 for(let i=0;i<2;i++)assert.equal((await t.raw(cmd,2026,base)).status,200);const state=await t.state(),sale=state.entries[0];assert.equal(state.entries.length,1);assert.equal(sale.kind,'sale');assert.equal(sale.credit,undefined);assert.equal(sale.amountCents,200000);assert.equal(sale.items[0].priceCents,100000);assert.equal(state.accounts[0].saleId,'paid-sale');assert.equal((await t.stores.catalog.get('catalog')).stockPools['["harina",""]'].quantity,stock);assert.equal(receiptData(sale).title,'Comprobante de venta');const draft=buildFiscalDraft(sale,anonymousConsumerFinal(),{cuit:'27415564223',pointOfSale:2,name:'Emisor de prueba',address:'Domicilio',iibb:'',startedOn:'2024-06-01'});assert.equal(draft.totalCents,200000);assert.equal(draft.type,11);
});
test('abonos de meses distintos y comisiones diferentes se contabilizan en su fecha, sin duplicarse al saldar',async()=>{
 const t=await harness();const methods=bps=>[{id:'pos',name:'Posnet',active:true,calculation:'sequential',charges:[{id:'fee',label:'Comisión',bps}]}];let state=await t.state();await t.command({action:'settings',settings:{...state.settings,paymentMethods:methods(100)}});await t.command({action:'createAccount',entry:{...t.sale('months'),date:'2026-11-01',customerId:t.customer.id,payments:[]}});
 await t.command({action:'collectAccount',id:'months',receiptId:'november',date:'2026-11-02',amountCents:50000,payments:[{method:'pos',grossCents:50000}]});state=await t.state();await t.command({action:'settings',settings:{...state.settings,paymentMethods:methods(200)}});state=await t.command({action:'collectAccount',id:'months',receiptId:'december',date:'2026-12-26',amountCents:150000,payments:[{method:'pos',grossCents:150000}]});const sale=state.entries.find(e=>e.kind==='sale');assert.equal(state.entries.length,2);assert.equal(sale.payments[0].grossCents,200000);assert.equal(sale.payments[0].feeCents,3500);assert.equal(entryTotals(sale).netCents,147000);assert.equal(financeReport(state,'11').netCents,49500);assert.equal(financeReport(state,'12').netCents,147000);assert.equal(financeReport(state,'all').netCents,196500);assert.equal(financeReport(state,'all').feeCents,3500);assert.equal(productSalesReport(state).rows[0].quantity,200);const restored=applyFinanceCommand(emptyFinance(2026),{action:'restore',data:state});assert.equal(financeReport(restored,'all').netCents,196500);
});
test('la caja cuenta solo el cobro actual al cerrar un fiado con abonos anteriores a su apertura',async()=>{
 const t=await harness();await t.command({action:'createAccount',entry:{...t.sale('cash-debt'),customerId:t.customer.id,payments:[]}});await t.command({action:'collectAccount',id:'cash-debt',receiptId:'before-open',date:'2026-12-25',amountCents:50000,payments:[{method:'cash',grossCents:50000}]});let state=await t.state();await t.command({action:'settings',settings:{...state.settings,cashEnabled:true}});await t.command({action:'openDrawer',id:'open-cash',date:'2026-12-25',openingCents:10000});state=await t.command({action:'collectAccount',id:'cash-debt',receiptId:'cash-sale',date:'2026-12-25',amountCents:150000,payments:[{method:'cash',grossCents:150000}]});assert.equal(drawerBalance(state,state.drawers[0]).expectedCents,160000);
});
async function legacyAccount(t,{billed=false,partial=false}={}){
 const original=await t.stores.catalog.get('catalog'),start=emptyFinance(2026),entry={...t.sale('legacy'),customer:t.customer.name,customerId:t.customer.id,payments:[]};let old=applyFinanceCommand(start,{action:'saveEntry',entry},'2026-12-25T12:00:00Z',original.products,null,{credit:true});const stock=applySaleStock(original,start,old,{action:'saveEntry',entry});old.accounts=[{id:'legacy',saleId:'legacy',date:'2026-12-25',customerId:t.customer.id,customer:t.customer.name,phone:t.customer.phone,totalCents:200000,status:'open',receipts:[]}];if(partial){const income=normalizeEntry({id:'legacy-abono',kind:'income',title:'Cobro anterior',category:'Cobros de fiados',date:'2026-12-25',amountCents:50000,payments:[{method:'cash',grossCents:50000}]},old.settings,2026,null,false,original.products,null,{collection:true});Object.assign(income,{sourceType:'account',linkId:'legacy',linkYear:2026});old.entries.push(income);old.accounts[0].receipts.push({entryId:income.id,date:income.date,amountCents:income.amountCents,year:2026});}
 await t.stores.catalog.setJSON('catalog',{...original,stockPools:stock.pools});await t.stores.finance.setJSON('year-2026',old);if(billed)await t.stores.fiscal.setJSON(fiscalSaleKey('production','legacy',2026,'legacy'),{status:'authorized',saleId:'legacy'});return old;
}
test('un fiado anterior conserva detalle, abonos y stock; su saldo produce la nueva venta una sola vez',async()=>{
 const t=await harness();await legacyAccount(t,{partial:true});let state=await t.state();assert.equal(state.entries.length,1);assert.equal(state.accounts[0].detail.items[0].quantity,200);assert.equal(state.accounts[0].originSaleId,'legacy');state=await t.command({action:'collectAccount',id:'legacy',receiptId:'migrated-sale',date:'2026-12-26',amountCents:150000,payments:[{method:'cash',grossCents:150000}]});assert.equal(state.entries.length,2);assert.equal(state.entries.filter(e=>e.kind==='sale').length,1);assert.equal(financeReport(state,'all').netCents,200000);assert.equal((await t.stores.catalog.get('catalog')).stockPools['["harina",""]'].quantity,1800);
});
test('un fiado facturado en la versión anterior conserva esa factura y no genera otra venta al cobrarlo',async()=>{
 const t=await harness();await legacyAccount(t,{billed:true});const state=await t.command({action:'collectAccount',id:'legacy',receiptId:'legacy-final',date:'2026-12-26',amountCents:200000,payments:[{method:'cash',grossCents:200000}]});assert.equal(state.accounts[0].status,'paid');assert.equal(state.accounts[0].legacyBilled,true);assert.equal(state.entries.filter(e=>e.kind==='sale').length,0);assert.equal(state.entries[0].kind,'income');assert.equal((await t.stores.fiscal.get(fiscalSaleKey('production','legacy',2026,'legacy'))).status,'authorized');
});
test('dos cobros completos simultáneos no pueden saldar dos veces el mismo fiado',async()=>{
 const t=await harness();await t.command({action:'createAccount',entry:{...t.sale('race'),customerId:t.customer.id,payments:[]}});const base=await t.state(),cmd=n=>({action:'collectAccount',id:'race',receiptId:'race-'+n,date:'2026-12-26',amountCents:200000,payments:[{method:'cash',grossCents:200000}]});const results=await Promise.all([t.raw(cmd(1),2026,base),t.raw(cmd(2),2026,base)]);assert.deepEqual(results.map(r=>r.status).sort(),[200,400]);const state=await t.state();assert.equal(state.entries.filter(e=>e.kind==='sale').length,1);assert.equal(financeReport(state,'all').netCents,200000);
});

test('una factura de prueba de un fiado anterior no sustituye la venta ni bloquea su futura factura real',async()=>{
 const t=await harness();await legacyAccount(t);await t.stores.fiscal.setJSON(fiscalSaleKey('homologation','legacy',2026,'legacy'),{status:'authorized',saleId:'legacy'});const state=await t.command({action:'collectAccount',id:'legacy',receiptId:'after-test',date:'2026-12-26',amountCents:200000,payments:[{method:'cash',grossCents:200000}]});assert.equal(state.entries.filter(e=>e.kind==='sale').length,1);assert.equal(state.accounts[0].legacyBilled,undefined);assert.equal(state.accounts[0].saleId,'after-test');
});

test('un fiado ya saldado antes de la actualización recupera una venta facturable sin repetir sus ingresos',async()=>{
 const t=await harness();const old=await legacyAccount(t,{partial:true});const income=normalizeEntry({id:'old-last',kind:'income',date:'2026-12-26',title:'Cobro anterior',category:'Cobros de fiados',amountCents:150000,payments:[{method:'cash',grossCents:150000}]},old.settings,2026,null,false,[],null,{collection:true});Object.assign(income,{sourceType:'account',linkId:'legacy',linkYear:2026});old.entries.push(income);Object.assign(old.accounts[0],{status:'paid',paidAt:'2026-12-26T12:00:00Z'});old.accounts[0].receipts.push({entryId:income.id,year:2026,date:income.date,amountCents:150000});await t.stores.finance.setJSON('year-2026',old);
 const state=await t.command({action:'migrateAccount',id:'legacy',date:'2026-12-26',migrationId:'recovered-sale'});assert.equal(state.entries.length,3);const sale=state.entries.find(e=>e.kind==='sale');assert.equal(sale.amountCents,200000);assert.equal(entryTotals(sale).netCents,0);assert.equal(financeReport(state,'all').netCents,200000);assert.equal(state.accounts[0].saleId,'recovered-sale');const again=await t.command({action:'migrateAccount',id:'legacy',date:'2026-12-26',migrationId:'another'});assert.equal(again.entries.length,3);assert.equal((await t.stores.catalog.get('catalog')).stockPools['["harina",""]'].quantity,1800);assert.equal(receiptData(sale).totalCents,200000);const restored=applyFinanceCommand(emptyFinance(2026),{action:'restore',data:state});assert.equal(financeReport(restored,'all').netCents,200000);
});

test('recibir desde proveedores activa un producto sin control, suma stock y conserva su precio público',async()=>{
 const t=await harness(),raw=await t.stores.catalog.get('catalog');raw.products.push(...validateProducts([{...raw.products[0],id:'nuevo-stock',name:'Nueces',stockMode:'off',stockQuantity:0,priceCents:321000}]));await t.stores.catalog.setJSON('catalog',raw);
 const setup={mode:'shared',unit:'g',units:1,variants:[]};
 const state=await t.command({action:'purchase',purchase:{id:'activate',supplierId:t.supplier.id,date:'2026-12-25',lines:[{productId:'nuevo-stock',quantity:1500,totalCents:100000,stockSetup:setup}]},paid:true,paymentMethod:'cash'});
 const catalog=await t.stores.catalog.get('catalog'),product=catalog.products.find(p=>p.id==='nuevo-stock');assert.equal(product.stockMode,'shared');assert.equal(product.stockUnit,'g');assert.equal(product.priceCents,321000);assert.equal(catalog.stockPools['["nuevo-stock",""]'].quantity,1500);assert.notEqual(catalog.version,raw.version);assert.equal(state.entries[0].kind,'expense');assert.equal(state.entries[0].amountCents,100000);assert.equal(state.purchases[0].lines[0].stockEnabled,true);
});

test('dos compras al activar stock se acumulan y repetir una no recibe la mercadería de nuevo',async()=>{
 const t=await harness(),raw=await t.stores.catalog.get('catalog');raw.products[0].stockMode='off';delete raw.stockPools['["harina",""]'];await t.stores.catalog.setJSON('catalog',raw);
 const base=await t.state(),setup={mode:'shared',unit:'g',units:1,variants:[]},body=n=>({action:'purchase',purchase:{id:'activate-'+n,supplierId:t.supplier.id,date:'2026-12-25',lines:[{productId:'harina',quantity:100,totalCents:10000,stockSetup:setup}]},paid:false,operationId:'activate-stock-'+n});
 const responses=await Promise.all([t.raw(body(1),2026,base),t.raw(body(2),2026,base)]);for(const response of responses)assert.equal(response.status,200,await response.clone().text());
 assert.equal((await t.stores.catalog.get('catalog')).stockPools['["harina",""]'].quantity,200);assert.equal((await t.raw(body(1),2026,base)).status,200);assert.equal((await t.state()).purchases.length,2);assert.equal((await t.stores.catalog.get('catalog')).stockPools['["harina",""]'].quantity,200);
});

test('una compra inválida no activa stock ni altera sus existencias anteriores',async()=>{
 const t=await harness(),raw=await t.stores.catalog.get('catalog');raw.products[0].stockMode='off';await t.stores.catalog.setJSON('catalog',raw);
 const command={action:'purchase',purchase:{id:'invalid-setup',supplierId:t.supplier.id,date:'2026-12-25',lines:[{productId:'harina',quantity:50,totalCents:0,stockSetup:{mode:'shared',unit:'g',units:1,variants:[]}}]},paid:false};
 assert.equal((await t.raw(command)).status,400);const catalog=await t.stores.catalog.get('catalog');assert.equal(catalog.products[0].stockMode,'off');assert.equal(catalog.stockPools['["harina",""]'].quantity,2000);
});

test('activar stock compartido en huevos respeta los consumos por docena y maple',async()=>{
 const t=await harness(),raw=await t.stores.catalog.get('catalog');const variants=[{id:'docena',name:'Docena',basis:'unit',baseGrams:100,min:1,step:1,active:true,inheritPrice:true,priceCents:0,stockUnits:12},{id:'maple',name:'Maple',basis:'unit',baseGrams:100,min:1,step:1,active:true,inheritPrice:true,priceCents:0,stockUnits:30}];
 raw.products.push(...validateProducts([{...raw.products[0],id:'huevos',name:'Huevos',basis:'unit',stockMode:'off',stockUnit:'unit',stockQuantity:0,variants}]));await t.stores.catalog.setJSON('catalog',raw);
 await t.command({action:'purchase',purchase:{id:'eggs-stock',supplierId:t.supplier.id,date:'2026-12-25',lines:[{productId:'huevos',quantity:60,totalCents:300000,stockSetup:{mode:'shared',unit:'unit',units:1,variants:[{id:'docena',units:12},{id:'maple',units:30}]}}]},paid:false});
 const catalog=await t.stores.catalog.get('catalog');assert.equal(catalog.stockPools['["huevos",""]'].quantity,60);assert.equal(catalog.products.find(p=>p.id==='huevos').variants.find(v=>v.id==='maple').stockUnits,30);
});

test('activar stock separado recibe solo la variante elegida y no reinicia las demás al repetir una compra',async()=>{
 const t=await harness(),raw=await t.stores.catalog.get('catalog'),variants=['salado','dulce'].map(id=>({id,name:id,basis:'unit',baseGrams:100,min:1,step:1,active:true,inheritPrice:true,priceCents:0}));
 raw.products.push(...validateProducts([{...raw.products[0],id:'snacks',name:'Snacks',basis:'unit',stockMode:'off',stockUnit:'unit',stockQuantity:0,variants}]));await t.stores.catalog.setJSON('catalog',raw);
 const setup={mode:'separate',unit:'unit',units:1,variants:variants.map(v=>({id:v.id,units:1}))};
 for(const [index,variant]of variants.entries())await t.command({action:'purchase',purchase:{id:'variant-stock-'+index,supplierId:t.supplier.id,date:'2026-12-25',lines:[{productId:'snacks',variantId:variant.id,quantity:(index+1)*10,totalCents:10000,stockSetup:setup}]},paid:false});
 const catalog=await t.stores.catalog.get('catalog');assert.equal(catalog.stockPools['["snacks","salado"]'].quantity,10);assert.equal(catalog.stockPools['["snacks","dulce"]'].quantity,20);assert.equal(catalog.products.find(p=>p.id==='snacks').stockMode,'separate');
});

test('la recuperación de una compra termina también la activación del stock sin duplicar cantidades',async()=>{
 const t=await harness(),raw=await t.stores.catalog.get('catalog');raw.products[0].stockMode='off';delete raw.stockPools['["harina",""]'];await t.stores.catalog.setJSON('catalog',raw);
 const original=t.stores.finance.setJSON.bind(t.stores.finance);let failing=true;t.stores.finance.setJSON=async(key,value,options)=>{if(failing&&value.purchases?.length)throw Error('Interrupción local');return original(key,value,options);};
 const command={action:'purchase',operationId:'activate-recover',purchase:{id:'activate-recover',supplierId:t.supplier.id,date:'2026-12-25',lines:[{productId:'harina',quantity:300,totalCents:20000,stockSetup:{mode:'shared',unit:'g',units:1,variants:[]}}]},paid:false},base=await t.state();
 assert.equal((await t.raw(command,2026,base)).status,503);failing=false;assert.equal((await t.raw(command,2026,base)).status,200);const catalog=await t.stores.catalog.get('catalog');assert.equal(catalog.products[0].stockMode,'shared');assert.equal(catalog.stockPools['["harina",""]'].quantity,300);assert.equal((await t.state()).purchases.length,1);
});
