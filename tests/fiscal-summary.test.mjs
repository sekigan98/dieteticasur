import test from 'node:test';
import assert from 'node:assert/strict';
import {fiscalSummaryPeriod,fiscalBillingSummary} from '../lib/fiscal-summary.mjs';
import {fiscalApi} from '../lib/server/fiscal-api.mjs';
import {sessionCookie} from '../lib/server/security.mjs';
process.env.ADMIN_PASSWORD='fiscal-summary-tests';process.env.ADMIN_SESSION_SECRET='summary-secret-'.repeat(5);
const config={environment:'homologation',configured:false,enabled:false,missing:[],cuit:'20123456786',pointOfSale:2,name:'Emisor',address:'Dirección',iibb:'Número',startedOn:'2024-01-01',certificate:'private',privateKey:'secret'};
function memory(){const rows=new Map();return {rows,async get(key){return structuredClone(rows.get(key)??null);},async setJSON(key,data){rows.set(key,structuredClone(data));}};}
function request(query,admin=true){const original=new Request('https://sur.test/api/admin/fiscal?year=2026&scope=summary&'+query,{headers:{origin:'https://sur.test'}});return admin?new Request(original,{headers:{...Object.fromEntries(original.headers),cookie:sessionCookie(original).split(';')[0]}}):original;}
const invoice=(number,date,totalCents,extra={})=>({key:'invoice-'+number,status:'authorized',environment:'production',type:11,number,date,saleDate:'2025-12-31',cae:'70000000000001',issuer:{cuit:'20123456786',pointOfSale:2},totalCents,...extra});
async function setup(){const services={fiscal:memory(),catalog:memory()};await services.fiscal.setJSON('ledger/production/2025',{records:[invoice(1,'2025-12-31',1250)]});await services.fiscal.setJSON('ledger/production/2026',{records:[invoice(2,'2026-01-01',2033),invoice(3,'2026-12-30',3000),invoice(4,'2026-12-31',4000),invoice(5,'2026-12-30',500000,{status:'pending'}),invoice(6,'2026-12-30',600000,{status:'rejected'}),invoice(70,'2026-12-30',900000,{environment:'homologation'})]});await services.fiscal.setJSON('ledger/production/2027',{records:[invoice(7,'2027-01-03',7000),invoice(8,'2027-01-04',8000)]});await services.fiscal.setJSON('ledger/homologation/2026',{records:[invoice(9,'2026-12-30',900000,{environment:'homologation'})]});return services;}

test('semanas completas de lunes a domingo cruzan año y mes; meses y años son calendarios',()=>{
 assert.deepEqual(fiscalSummaryPeriod('week',{week:'2026-12-30'}),{from:'2026-12-28',to:'2027-01-03'});
 assert.deepEqual(fiscalSummaryPeriod('week',{week:'2027-01-03'}),{from:'2026-12-28',to:'2027-01-03'});
 assert.deepEqual(fiscalSummaryPeriod('month',{month:'2024-02'}),{from:'2024-02-01',to:'2024-02-29'});
 assert.deepEqual(fiscalSummaryPeriod('month',{month:'2026-02'}),{from:'2026-02-01',to:'2026-02-28'});
 assert.deepEqual(fiscalSummaryPeriod('year',{year:'2026'}),{from:'2026-01-01',to:'2026-12-31'});
 assert.deepEqual(fiscalSummaryPeriod('range',{from:'2025-12-31',to:'2026-01-01'}),{from:'2025-12-31',to:'2026-01-01'});
});
test('las fechas vacías, imposibles o invertidas no generan un período o un total engañoso',()=>{
 for(const [mode,values]of [['week',{week:''}],['month',{month:'2026-13'}],['month',{month:'2026-2'}],['year',{year:''}],['year',{year:'2026.5'}],['year',{year:'2019'}],['range',{from:'2026-02-30',to:'2026-03-01'}],['range',{from:'2026-12-31',to:'2026-12-01'}]])assert.throws(()=>fiscalSummaryPeriod(mode,values));
});
test('total solo de facturas confirmadas de Producción, con límites inclusivos por fecha de emisión',()=>{
 const records=[invoice(1,'2026-12-01',1234),invoice(2,'2026-12-31',5678),invoice(3,'2027-01-01',9999),invoice(4,'2026-12-15',100000,{status:'pending'}),invoice(5,'2026-12-15',100000,{status:'rejected'}),invoice(6,'2026-12-15',100000,{environment:'homologation'})];
 const summary=fiscalBillingSummary(records,{from:'2026-12-01',to:'2026-12-31'});assert.equal(summary.totalCents,6912);assert.equal(summary.invoiceCount,2);assert.equal(summary.environment,'production');
 assert.equal(fiscalBillingSummary([],{from:'2026-12-01',to:'2026-12-31'}).totalCents,0);
});
test('reintentos e índices repetidos no duplican la misma factura y los puntos de venta se cuentan por separado',()=>{
 const first=invoice(1,'2026-12-30',10001),range={from:'2026-12-01',to:'2026-12-31'};
 const summary=fiscalBillingSummary([first,{...first,key:'recovered'},invoice(1,'2026-12-30',9999,{issuer:{cuit:'20123456786',pointOfSale:3}})],range);assert.equal(summary.totalCents,20000);assert.equal(summary.invoiceCount,2);
 assert.throws(()=>fiscalBillingSummary([first,{...first,totalCents:1}],range),/inconsistentes/);
});
test('una factura aprobada incompleta no se descarta silenciosamente para mostrar un total menor',()=>{
 const range={from:'2026-12-01',to:'2026-12-31'};
 for(const extra of [{cae:''},{totalCents:-1},{totalCents:1.5},{issuer:{pointOfSale:2}},{number:0},{date:undefined}])assert.throws(()=>fiscalBillingSummary([invoice(1,'2026-12-30',100,extra)],range),/incompletos/);
});
test('consulta semanal y entre fechas recorre todos los años necesarios, sin emisión ni escrituras',async()=>{
 const services=await setup(),before=structuredClone([...services.fiscal.rows]),client={authorize:()=>assert.fail('No debe emitir'),consult:()=>assert.fail('No necesita consultar ARCA'),lastNumber:()=>assert.fail('No reserva números')};
 const week=await(await fiscalApi(request('from=2026-12-28&to=2027-01-03'),services,{config,client})).json();assert.equal(week.summary.totalCents,14000);assert.equal(week.summary.invoiceCount,3);assert.equal(week.summary.environment,'production');assert.equal(week.summary.currency,'ARS');
 const range=await(await fiscalApi(request('from=2025-12-31&to=2026-01-01'),services,{config,client})).json();assert.equal(range.summary.totalCents,3283);assert.equal(range.summary.invoiceCount,2);
 assert.deepEqual([...services.fiscal.rows],before);assert.equal(services.catalog.rows.size,0);assert.deepEqual(Object.keys(week),['summary']);assert.equal(week.config,undefined);
});
test('ambiente de emisión, búsqueda y estado del historial no cambian el total real del resumen',async()=>{
 const services=await setup();const result=await(await fiscalApi(request('from=2026-01-01&to=2026-12-31&environment=homologation&status=pending&query=nada'),services,{config})).json();assert.equal(result.summary.totalCents,9033);assert.equal(result.summary.invoiceCount,3);
});
test('la autorización guardada pero pendiente de indexar también se cuenta una sola vez',async()=>{
 const services=await setup(),saved=invoice(10,'2026-12-30',1010);await services.catalog.setJSON('catalog',{fiscalPending:{key:saved.key,environment:'production'}});await services.fiscal.setJSON(saved.key,saved);
 let result=await(await fiscalApi(request('from=2026-12-01&to=2026-12-31'),services,{config})).json();assert.equal(result.summary.totalCents,8010);assert.equal(result.summary.invoiceCount,3);
 const ledger=await services.fiscal.get('ledger/production/2026');ledger.records.push(saved);await services.fiscal.setJSON('ledger/production/2026',ledger);
 result=await(await fiscalApi(request('from=2026-12-01&to=2026-12-31'),services,{config})).json();assert.equal(result.summary.totalCents,8010);assert.equal(result.summary.invoiceCount,3);
});
test('el resumen es privado y los errores no se convierten en un total cero',async()=>{
 const services=await setup();await assert.rejects(()=>fiscalApi(request('',false),services,{config}),error=>error.status===401);
 for(const query of ['from=2026-12-31&to=2026-12-01','from=2026-02-30&to=2026-03-01'])await assert.rejects(()=>fiscalApi(request(query),services,{config}),error=>error.status===400);
 const ledger=await services.fiscal.get('ledger/production/2026');ledger.records.push(invoice(33,'2026-12-30',3000,{cae:''}));await services.fiscal.setJSON('ledger/production/2026',ledger);
 await assert.rejects(()=>fiscalApi(request(''),services,{config}),error=>error.status===409);
});
