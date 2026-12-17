import test from 'node:test';
import assert from 'node:assert/strict';
import {fiscalApi} from '../lib/server/fiscal-api.mjs';
import {sessionCookie} from '../lib/server/security.mjs';
process.env.ADMIN_PASSWORD='fiscal-history-tests';process.env.ADMIN_SESSION_SECRET='h'.repeat(64);
function memory(){const rows=new Map();return {rows,async get(key){return structuredClone(rows.get(key)??null);},async setJSON(key,data){rows.set(key,structuredClone(data));}};}
const config={environment:'production',configured:false,enabled:false,missing:[],cuit:'20123456786',pointOfSale:2,name:'Emisor',address:'Dirección',iibb:'Número',startedOn:'2024-01-01',certificate:'private',privateKey:'secret'};
function request(query,admin=true){const r=new Request('https://sur.test/api/admin/fiscal?year=2026&'+query,{headers:{origin:'https://sur.test'}});return admin?new Request(r,{headers:{...Object.fromEntries(r.headers),cookie:sessionCookie(r).split(';')[0]}}):r;}
const record=(key,date,number,environment='production',point=2)=>({key,date,number,environment,status:'authorized',authorizedAt:date+'T15:00:00Z',buyer:{name:'A CONSUMIDOR FINAL',documentType:99,document:'0'},issuer:{pointOfSale:point},totalCents:123456});
async function setup(){const services={fiscal:memory(),catalog:memory()},old=record('old','2025-12-31',900),a=record('a','2026-01-01',800),b=record('b','2026-12-14',1,'production',3),trial=record('trial','2026-12-14',2,'homologation'),future=record('future','2027-01-01',2);await services.fiscal.setJSON('ledger/production/2025',{records:[old]});await services.fiscal.setJSON('ledger/production/2026',{records:[a,b,{...a,key:'rejected',status:'rejected'}]});await services.fiscal.setJSON('ledger/homologation/2026',{records:[trial]});await services.fiscal.setJSON('ledger/production/2027',{records:[future]});return services;}
test('el historial consulta ambos ambientes sin cambiar el usado para emitir, y ordena por fecha',async()=>{
 const services=await setup(),before=structuredClone([...services.fiscal.rows]);
 const result=await(await fiscalApi(request('environment=all'),services,{config})).json();assert.deepEqual(result.invoices.map(row=>row.key),['trial','b','a']);assert.equal(result.config.environment,'production');assert.equal(result.config.configured,false);assert.equal(result.config.privateKey,undefined);assert.equal(result.config.certificate,undefined);assert.deepEqual([...services.fiscal.rows],before);
 const current=await(await fiscalApi(request(''),services,{config})).json();assert.deepEqual(current.invoices.map(row=>row.key),['b','a']);
});
test('las fechas del historial son de emisión, inclusivas y pueden atravesar años',async()=>{
 const services=await setup();let data=await(await fiscalApi(request('environment=production&from=2025-12-31&to=2026-01-01'),services,{config})).json();assert.deepEqual(data.invoices.map(row=>row.key),['a','old']);
 data=await(await fiscalApi(request('environment=all&from=2026-12-14&to=2027-01-01'),services,{config})).json();assert.deepEqual(data.invoices.map(row=>row.key),['future','trial','b']);
 data=await(await fiscalApi(request('environment=homologation&from=2026-12-14&to=2026-12-14'),services,{config})).json();assert.deepEqual(data.invoices.map(row=>row.key),['trial']);
});
test('consultar facturas requiere sesión y rechaza filtros inválidos sin emitir ni escribir',async()=>{
 const services=await setup();await assert.rejects(()=>fiscalApi(request('environment=all',false),services,{config}),e=>e.status===401);
 for(const query of ['environment=otro','from=2026-12-20&to=2026-12-01','from=2026-02-30&to=2026-03-01'])await assert.rejects(()=>fiscalApi(request(query),services,{config}),e=>e.status===400);
 assert.equal(services.catalog.rows.size,0);
});

test('Movimientos cruza año de venta, ambiente y gestión, y muestra una emisión pendiente',async()=>{
 const services={fiscal:memory(),catalog:memory()};
 const production={...record('production','2026-01-02',51),saleId:'sale-old',year:2025,generation:'current'};
 const trial={...record('trial','2025-12-31',19,'homologation'),saleId:'sale-old',year:2025,generation:'current'};
 const stale={...production,key:'stale',saleId:'stale',generation:'archived'};
 const otherYear={...production,key:'other-year',saleId:'recent',year:2026};
 const pending={key:'pending',saleId:'waiting',year:2025,generation:'current',environment:'production'};
 await services.fiscal.setJSON('ledger/production/2026',{records:[production,stale,otherYear]});
 await services.fiscal.setJSON('ledger/homologation/2025',{records:[trial]});
 await services.catalog.setJSON('catalog',{fiscalPending:pending});
 const route=new Request('https://sur.test/api/admin/fiscal?year=2025&scope=movements&generation=current');
 const req=new Request(route,{headers:{cookie:sessionCookie(route).split(';')[0]}});
 const data=await(await fiscalApi(req,services,{config})).json();
 assert.deepEqual(data.records,[
  {saleId:'sale-old',year:2025,environment:'homologation',status:'authorized',label:'00002-00000019',needsRecovery:false},
  {saleId:'sale-old',year:2025,environment:'production',status:'authorized',label:'00002-00000051',needsRecovery:false},
  {saleId:'waiting',year:2025,environment:'production',status:'pending',label:null,needsRecovery:true},
 ]);
 await services.fiscal.setJSON(pending.key,{...production,...pending});
 const recovered=(await(await fiscalApi(req,services,{config})).json()).records.find(row=>row.saleId==='waiting');
 assert.equal(recovered.status,'authorized');
 assert.equal(recovered.needsRecovery,true);
});
