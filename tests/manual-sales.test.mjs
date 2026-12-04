import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PDFDocument} from 'pdf-lib';
import {normalizeSaleItems,productSalesReport,soldQuantity} from '../lib/sales.mjs';
import {applyFinanceCommand,emptyFinance,financeReport,csvFinance} from '../lib/finance.mjs';
import {receiptData,buildReceiptPdf} from '../lib/receipt.mjs';
import {defaultSettings} from '../lib/catalog.mjs';
import {createHandler} from '../netlify/functions/sur-api.mjs';

const product={id:'almendra',name:'Harina de almendras',category:'Harinas',description:'',basis:'weight',baseGrams:100,priceCents:500000,min:1,step:1,active:true,image:'',stockMode:'shared',stockUnit:'g',stockQuantity:1000,stockUnits:1};
const products=[product];
const manual=(extra={})=>({manual:true,productId:'manual-prueba',name:'Producto pesable',quantity:1,priceCents:502300,...extra});
const entry=(items=[manual()],grossCents=502300,extra={})=>({id:'venta-manual',kind:'sale',date:'2026-12-04',precision:'day',title:'Venta confirmada',category:'Ventas',saleScope:'single',items,payments:[{method:'cash',grossCents}],...extra});
const save=(state=emptyFinance(2026),value=entry())=>applyFinanceCommand(state,{action:'saveEntry',entry:value},'2026-12-04T12:00:00Z',products);

test('el importe manual cobra el precio exacto sin inventar peso y permite completar los $23 de una venta mixta',()=>{
  const standalone=save().entries[0];assert.equal(standalone.amountCents,502300);assert.equal(standalone.items[0].totalCents,502300);assert.equal(soldQuantity(standalone.items[0]),'');
  const mixed=save(emptyFinance(2026),entry([{productId:'almendra',quantity:100},manual({priceCents:2300})]));
  assert.equal(mixed.entries[0].amountCents,502300);assert.equal(mixed.entries[0].items[0].quantity,100);assert.equal(mixed.entries[0].items[1].totalCents,2300);
  assert.throws(()=>save(emptyFinance(2026),entry([manual()],502299)),/coincidir/);
});

test('la línea manual valida identificador, concepto, importe, tipo y cantidad sin permitir convertir productos reales',()=>{
  for(const change of [{priceCents:0},{priceCents:-1},{priceCents:1.5},{priceCents:100000001},{quantity:2},{quantity:100},{basis:'weight'},{variantId:'sabor'},{name:''},{name:'x'.repeat(121)},{productId:'almendra'},{manual:'true'}])assert.throws(()=>normalizeSaleItems([manual(change)],products),JSON.stringify(change));
  assert.throws(()=>normalizeSaleItems([manual(),manual()],products),/repetidos/);
  assert.throws(()=>normalizeSaleItems([manual()], [{...product,id:'manual-prueba'}]),/Identificador/);
  const old=normalizeSaleItems([manual()],products);
  assert.throws(()=>normalizeSaleItems([{...old[0],manual:false}],products,old),/convertir/);
  const existing=normalizeSaleItems([{productId:'almendra',quantity:100}],products);
  const tampered=normalizeSaleItems([{...existing[0],priceCents:1,totalCents:1}],products,existing);assert.equal(tampered[0].priceCents,500000);
});

test('editar el concepto o importe manual conserva el historial y mantiene la conciliación con los medios de pago',()=>{
  let state=save();state=save(state,entry([manual({name:'Cobro pendiente',priceCents:702350})],702350));
  const saved=state.entries[0];assert.equal(saved.items[0].name,'Cobro pendiente');assert.equal(saved.items[0].priceCents,702350);assert.equal(saved.history[0].previous.items[0].totalCents,502300);
  state=applyFinanceCommand(state,{action:'voidEntry',id:saved.id});assert.equal(financeReport(state).grossCents,0);
  state=applyFinanceCommand(state,{action:'restoreEntry',id:saved.id});assert.equal(financeReport(state).grossCents,702350);
});

test('el ranking excluye importes manuales en ventas mixtas y conserva el ingreso total de la gestión',()=>{
  let state=save(emptyFinance(2026),entry([{productId:'almendra',quantity:100},manual({priceCents:2300})]));
  state=save(state,entry([manual()],502300,{id:'solo-manual'}));
  const report=productSalesReport(state,'12');assert.equal(report.rows.length,1);assert.equal(report.rows[0].productId,'almendra');assert.equal(report.rows[0].quantity,100);assert.equal(report.revenueCents,500000);assert.equal(report.detailedSales,1);assert.equal(report.undetailedSales,1);assert.equal(financeReport(state).grossCents,1004600);
});

test('respaldo, CSV y comprobante preservan el concepto e importe manual sin mostrar gramos ni unidades',async()=>{
  const state=save(),saved=state.entries[0],copy=JSON.parse(JSON.stringify(state));
  const restored=applyFinanceCommand(emptyFinance(2026),{action:'restore',data:copy});assert.deepEqual(restored.entries[0].items,saved.items);
  copy.entries[0].items[0].totalCents=1;assert.throws(()=>applyFinanceCommand(emptyFinance(2026),{action:'restore',data:copy}),/subtotal/);
  const csv=csvFinance(state);assert.match(csv,/Producto pesable: Importe manual \(5023\)/);assert.doesNotMatch(csv,/1 unidades/);
  const data=receiptData(saved,defaultSettings);assert.equal(data.lines[0].quantity,'');assert.equal(data.lines[0].price,'Importe manual');assert.equal(data.lines[0].totalCents,502300);
  const bytes=await buildReceiptPdf(saved,defaultSettings,await readFile(new URL('../public/logo-comprobante.png',import.meta.url)));const pdf=await PDFDocument.load(bytes);assert.equal(pdf.getPageCount(),1);
});

function store(){const rows=new Map();return{async get(key){return structuredClone(rows.get(key)?.data??null);},async getWithMetadata(key){return structuredClone(rows.get(key)??null);},async setJSON(key,data,options={}){const old=rows.get(key);if(options.onlyIfNew&&old||options.onlyIfMatch&&old?.etag!==options.onlyIfMatch)return{modified:false};const etag=crypto.randomUUID();rows.set(key,{data:structuredClone(data),etag});return{modified:true,etag};}};}
async function harness(){
  process.env.ADMIN_PASSWORD='manual-sales-test-password';process.env.ADMIN_SESSION_SECRET='manual-sales-test-secret-'.repeat(4);
  const stores={catalog:store(),finance:store(),images:store(),security:store()},handler=createHandler(()=>stores);let cookie='';
  const call=(path,method='GET',body,authorized=true)=>handler(new Request('https://sur.test/api/'+path,{method,headers:{origin:'https://sur.test','Content-Type':'application/json',...(authorized?{cookie}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})}),{ip:'manual-sales-test'});
  const login=await call('session','POST',{password:process.env.ADMIN_PASSWORD});cookie=login.headers.get('set-cookie').split(';')[0];
  const catalog=await(await call('admin/catalog')).json();assert.equal((await call('admin/catalog','PUT',{...catalog,products,published:true})).status,200);
  const state=async()=>await(await call('admin/finance?year=2026')).json();
  const command=(state,action)=>call('admin/finance?year=2026','POST',{version:state.version,generation:state.generation,...action});
  const stock=async()=>(await(await call('admin/catalog')).json()).products[0].stockQuantity;
  return{call,state,command,stock};
}

test('API: un importe manual requiere sesión, persiste y nunca aparece en el catálogo ni se acepta por WhatsApp',async()=>{
  const t=await harness(),before=await t.state();
  assert.equal((await t.call('admin/finance?year=2026','POST',{action:'saveEntry',entry:entry()},false)).status,401);
  const response=await t.command(before,{action:'saveEntry',entry:entry()});assert.equal(response.status,200);assert.equal((await t.state()).entries[0].items[0].manual,true);assert.equal(await t.stock(),1000);
  const catalog=await(await t.call('catalog')).json();assert.equal(catalog.products.length,1);assert.doesNotMatch(JSON.stringify(catalog),/Producto pesable|manual-prueba/);
  const quote={customer:'Cliente ficticio',fulfillment:'local',catalogVersion:catalog.version,items:[{id:'manual-prueba',quantity:1,manual:true,priceCents:1}]};assert.equal((await t.call('quote','POST',quote,false)).status,400);
});

test('API: editar, anular y restaurar una venta mixta ajusta únicamente el stock del producto real',async()=>{
  const t=await harness();let state=await t.state();
  let response=await t.command(state,{action:'saveEntry',entry:entry([{productId:'almendra',quantity:100},manual({priceCents:2300})])});assert.equal(response.status,200);state=await response.json();assert.equal(await t.stock(),900);
  response=await t.command(state,{action:'saveEntry',entry:entry([{productId:'almendra',quantity:100},manual({priceCents:4600})],504600)});assert.equal(response.status,200);state=await response.json();assert.equal(await t.stock(),900);
  response=await t.command(state,{action:'voidEntry',id:'venta-manual'});assert.equal(response.status,200);state=await response.json();assert.equal(await t.stock(),1000);
  response=await t.command(state,{action:'restoreEntry',id:'venta-manual'});assert.equal(response.status,200);assert.equal(await t.stock(),900);
});
