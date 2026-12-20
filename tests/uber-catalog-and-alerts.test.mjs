import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import ExcelJS from 'exceljs';
import webPush from 'web-push';
import {createHandler} from '../netlify/functions/sur-api.mjs';
import {defaultSettings} from '../lib/catalog.mjs';
import {inventoryToday} from '../lib/inventory.mjs';
import {notifyOrderSaved} from '../lib/server/order-alerts.mjs';
import {sessionCookie} from '../lib/server/security.mjs';

process.env.ADMIN_PASSWORD='clave-pruebas-catalogo-y-avisos';
process.env.ADMIN_SESSION_SECRET='fixture-catalogo-avisos-'.repeat(4);
const origin='https://sur.test';
const month=inventoryToday().slice(0,7);
const unit={id:'yerba',name:'Yerba de prueba',description:'Paquete de prueba',category:'Almacén',categories:['Almacén','Infusiones'],basis:'unit',baseGrams:100,min:1,step:1,priceCents:420000,active:true,image:'/api/image/00000000-0000-0000-0000-000000000001',barcode:'0012345678901'};
const weight={...unit,id:'granola',name:'Granola de prueba',category:'Cereales',categories:['Cereales'],basis:'weight',min:50,step:25,priceCents:86000,barcode:'',stockMode:'shared',stockUnit:'g',stockQuantity:325,stockUnits:1};

function store(){
  const rows=new Map();
  return {
    async get(key){return structuredClone(rows.get(key)?.data??null);},
    async getWithMetadata(key){return structuredClone(rows.get(key)??null);},
    async setJSON(key,data,options={}){
      const old=rows.get(key);
      if(options.onlyIfNew&&old||options.onlyIfMatch&&old?.etag!==options.onlyIfMatch)return {modified:false};
      rows.set(key,{data:structuredClone(data),etag:randomUUID()});
      return {modified:true};
    },
  };
}

async function setup(notify){
  const services={catalog:store(),finance:store(),security:store(),fiscal:store()};
  await services.catalog.setJSON('catalog',{version:'catalogo-actual',published:true,settings:defaultSettings,products:[unit,weight,{...weight,id:'agotado',name:'Granel agotado',stockQuantity:10},{...unit,id:'inactivo',name:'Fuera de catálogo',active:false}]});
  const handler=createHandler(()=>services,notify);
  const call=(path,{admin=false,body}={})=>{
    const original=new Request(origin+'/api/'+path,{method:body?'POST':'GET',headers:{origin,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
    const request=admin?new Request(original,{headers:{...Object.fromEntries(original.headers),cookie:sessionCookie(original).split(';')[0]}}):original;
    return handler(request,{ip:'fixture'});
  };
  return {services,call};
}

test('exporta la plantilla privada con precios numéricos, códigos, stock y cantidades por kilo',async()=>{
  const {call}=await setup();
  assert.equal((await call('admin/catalogo-uber-eats')).status,401);
  const response=await call('admin/catalogo-uber-eats?sinAlcohol=1',{admin:true});
  assert.equal(response.status,200,await response.clone().text());
  assert.match(response.headers.get('content-disposition'),/\.xlsx/);
  const workbook=new ExcelJS.Workbook();
  await workbook.xlsx.load(await response.arrayBuffer());
  const regular=workbook.getWorksheet('Información del catalog');
  const weighted=workbook.getWorksheet('Artículos con peso variable');
  assert.equal(regular.getCell('D3').value,'Precio (impuestos incluidos)');
  assert.equal(regular.getCell('C4').value,unit.name);
  assert.equal(regular.getCell('D4').value,4200);
  assert.equal(regular.getCell('E4').value,0);
  assert.equal(regular.getCell('G4').value,unit.barcode);
  assert.equal(regular.getCell('H4').value,origin+unit.image);
  assert.equal(regular.getCell('J4').value,null);
  assert.equal(regular.getCell('F5').value,0);
  assert.equal(regular.getCell('C6').value,null);
  assert.deepEqual(weighted.getRow(6).values.slice(7),[8600,'WEIGHT','kg','WEIGHT','kg',0.05,0.325,0.025,0.1]);
  assert.equal(weighted.getCell('E7').value,null);
  assert.equal(workbook.getWorksheet('Template_Search&Browse').getCell('E4').value,null);
  assert.equal(workbook.getWorksheet('Horarios de la tienda').getCell('A3').value,null);
});

test('el pedido guardado dispara un aviso una sola vez, incluso si se reenvía el mismo pedido',async()=>{
  const received=[];
  const {services,call}=await setup(async(_store,reference)=>{
    const saved=await services.finance.get('web-orders-'+month);
    assert.ok(saved.orders.find(order=>order.reference===reference));
    received.push(reference);
    throw Error('El servicio de avisos no está disponible');
  });
  const body={requestId:randomUUID(),intentMonth:month,catalogVersion:'catalogo-actual',customer:'Comprador de prueba',payment:'Efectivo',fulfillment:'local',items:[{id:'yerba',quantity:1}]};
  const first=await call('orders',{body});
  assert.equal(first.status,201,await first.clone().text());
  const order=await first.json();
  assert.equal((await call('orders',{body})).status,200);
  assert.deepEqual(received,[order.reference]);
  const feed=await(await call('admin/order-alerts?feed=1',{admin:true})).json();
  assert.deepEqual(feed,{month,pending:1,recent:[order.reference]});
});

test('los avisos usan permisos de administrador, registro por dispositivo y bajas de endpoints vencidos',async()=>{
  const {services,call}=await setup();
  assert.equal((await call('admin/order-alerts')).status,401);
  const config=await(await call('admin/order-alerts',{admin:true})).json();
  assert.deepEqual(Object.keys(config),['publicKey']);
  const sameConfig=await(await call('admin/order-alerts',{admin:true})).json();
  assert.equal(sameConfig.publicKey,config.publicKey);
  const keys={p256dh:webPush.generateVAPIDKeys().publicKey,auth:randomBytes(16).toString('base64url')};
  const subscription={endpoint:'https://fcm.googleapis.com/fcm/send/fixture',keys};
  const enable=subscription=>call('admin/order-alerts',{admin:true,body:{action:'enable',subscription}});
  assert.equal((await enable({...subscription,endpoint:'http://127.0.0.1/test'})).status,400);
  assert.equal((await enable(subscription)).status,200);
  assert.equal((await enable(subscription)).status,200);
  const received=[];
  const reference='DS-0987654321ABCDEF';
  const send=async(device,payload)=>{
    received.push([device.endpoint,JSON.parse(payload)]);
    const error=Error('Vencido');
    error.statusCode=410;
    throw error;
  };
  await notifyOrderSaved(services.security,reference,{send});
  await notifyOrderSaved(services.security,reference,{send});
  assert.deepEqual(received,[[subscription.endpoint,{reference}]]);
  assert.equal((await enable(subscription)).status,200);
  assert.equal((await call('admin/order-alerts',{admin:true,body:{action:'disable',endpoint:subscription.endpoint}})).status,200);
  await notifyOrderSaved(services.security,reference,{send});
  assert.equal(received.length,1);
});
