import {serviceCapabilities,serviceModes,industries,legacyClassification,legacyKind,defaultServicePreferences,attendanceOptions,visibilityOptions} from '../business-model.mjs';
import {emptyShop} from '../shop.mjs';
import {fail} from './validation.mjs';
import {audit} from './vault.mjs';

export const servicesPreview=()=>process.env.DELTHA_SERVICES_PREVIEW==='true';
export const servicesSignupPreview=()=>servicesPreview()&&(process.env.NODE_ENV!=='production'||process.env.DELTHA_SERVICE_SIGNUP_PREVIEW==='true');
const features=serviceCapabilities.map(({id})=>id);
const modes=serviceModes.map(({id})=>id);
const protectedKeys=['operatingType','industry','classification','business','capabilities','serviceSettings','servicePreferences'];

export function businessFields(input) {
  const {operatingType,industry}=input;
  if(!Object.hasOwn(industries,operatingType)||!industries[operatingType].some(([key])=>key===industry))
    fail('Elegí cómo funciona tu negocio y su rubro.');
  return {operatingType,industry};
}

export function registrationBusiness(input) {
  const selection=businessFields(input);
  if(input.confirmBusiness!==true) fail('Confirmá el rubro y la forma de operar antes de crear el negocio.');
  if(selection.operatingType==='services'&&!servicesSignupPreview()) fail('El registro de establecimientos de servicios todavía no está disponible.',403);
  if(input.businessType!==undefined&&input.businessType!==legacyKind(selection)) fail('Revisá el rubro que elegiste.');
  return selection;
}

export async function createStoreWithBusiness(tx,{storeId,userId,slug,name,selection}) {
  const shop={...emptyShop(name),businessType:legacyKind(selection)};
  await tx.query('INSERT INTO deltha_stores(id,owner_id,slug,data) VALUES($1,$2,$3,$4)',[storeId,userId,slug,JSON.stringify(shop)]);
  await tx.query('INSERT INTO deltha_business_profiles(store_id,operating_type,industry,actor_id) VALUES($1,$2,$3,$4)',
    [storeId,selection.operatingType,selection.industry,userId]);
  if(selection.operatingType==='services') {
    await tx.query('INSERT INTO deltha_service_settings(store_id,granted,preferences) VALUES($1,$2,$3)',
      [storeId,JSON.stringify(features),JSON.stringify(defaultServicePreferences())]);
  }
  await audit(tx,userId,'business.classified',storeId,{storeId,origin:null,destination:selection,reason:'Confirmado al registrar el negocio'});
  return storeId;
}

export function assertBusinessEdit(previous,input) {
  if(!input||typeof input!=='object'||Array.isArray(input)) return;
  if(protectedKeys.some(key=>Object.hasOwn(input,key))||
    Object.hasOwn(input,'businessType')&&input.businessType!==(previous.businessType||'commerce'))
    fail('El rubro está bloqueado. Podés solicitar un cambio en Configuración.',409,{code:'BUSINESS_TYPE_LOCKED'});
}

export async function businessProfile(db,store) {
  const record=(await db.query('SELECT * FROM deltha_business_profiles WHERE store_id=$1',[store.id])).rows[0];
  const classification=record?{operatingType:record.operating_type,industry:record.industry}:legacyClassification(store.data?.businessType);
  return {...classification,revision:record?.revision||0,legacy:!record,confirmedAt:record?.classified_at||null};
}

function list(value,allowed) {
  if(!Array.isArray(value)||value.some(v=>!allowed.includes(v))||new Set(value).size!==value.length)
    fail('Revisá las funciones seleccionadas.');
  return allowed.filter(v=>value.includes(v));
}

export function grantedCapabilities(value) {
  return list(value,features);
}

export function validateServicePreferences(input,granted,previous=defaultServicePreferences()) {
  if(!input||typeof input!=='object'||Array.isArray(input)) fail('Revisá las preferencias de servicios.');
  const enabled=list(input.enabled,features),publicModes=list(input.publicModes,modes);
  if(enabled.some(key=>!granted.includes(key)&&!previous.enabled.includes(key)))
    fail('Deltha todavía no habilitó alguna de las funciones elegidas para este negocio.',403);
  if(publicModes.some(key=>!enabled.includes(key))) fail('Activá la modalidad interna antes de elegir su visibilidad.');
  if(!attendanceOptions.some(([key])=>key===input.attendance)||!visibilityOptions.some(([key])=>key===input.priceVisibility)
    ||!['solo','team'].includes(input.workStyle)) fail('Revisá cómo atendés y cómo mostrás los precios.');
  if(input.workStyle==='team'&&!enabled.includes('team')) fail('Elegí Trabajo en equipo para esa forma de atención.');
  return {enabled,publicModes,attendance:input.attendance,workStyle:input.workStyle,priceVisibility:input.priceVisibility};
}

export async function serviceSettings(db,storeId) {
  const row=(await db.query('SELECT store_id,granted,preferences,revision FROM deltha_service_settings WHERE store_id=$1',[storeId])).rows[0];
  const preferences={...defaultServicePreferences(),...row?.preferences};
  const granted=row?.granted||[];
  const preview=servicesPreview();
  return {
    registered:!!row,revision:row?.revision||0,preferences,granted,preview,
    ...(preview&&process.env.DELTHA_SERVICE_OPERATIONS_PREVIEW==='true'?{operations:true}:{}),
    enabled:preview?preferences.enabled.filter(key=>granted.includes(key)):[],
  };
}

export async function businessContext(db,store,role='owner') {
  const [profile,settings]=await Promise.all([businessProfile(db,store),serviceSettings(db,store.id)]);
  const retail=profile.operatingType!=='services'||settings.enabled.includes('products');
  const orders=profile.operatingType==='services'&&!retail&&(await db.query('SELECT id FROM deltha_orders WHERE store_id=$1 LIMIT 1',[store.id])).rows.length>0;
  if(role!=='owner') return {profile,retail,history:{orders}};
  let history={appointments:false,meetings:false,inquiries:false,services:false,team:false};
  if(settings.registered) {
    history=(await db.query(
      "SELECT EXISTS(SELECT 1 FROM deltha_service_bookings WHERE store_id=$1 AND mode='appointments') AS appointments, "+
      "EXISTS(SELECT 1 FROM deltha_service_bookings WHERE store_id=$1 AND mode='meetings') AS meetings, "+
      'EXISTS(SELECT 1 FROM deltha_service_cases WHERE store_id=$1) AS inquiries, '+
      'EXISTS(SELECT 1 FROM deltha_service_items WHERE store_id=$1) AS services, '+
      '(EXISTS(SELECT 1 FROM deltha_members WHERE store_id=$1 AND active) OR $2 AND EXISTS(SELECT 1 FROM deltha_service_team_commissions WHERE store_id=$1)) AS team, '+
      '($2 AND EXISTS(SELECT 1 FROM deltha_service_supplies WHERE store_id=$1)) AS supplies',[store.id,settings.operations===true],
    )).rows[0];
  }
  return {profile,retail,settings,history:{...history,orders}};
}

export async function sharedBusinessTools(db,storeId,kind) {
  if(kind!=='services') return {retail:true,inventory:true,team:true};
  const settings=await serviceSettings(db,storeId);
  const retail=settings.enabled.includes('products');
  return {retail,inventory:retail||settings.enabled.includes('supplies'),team:settings.enabled.includes('team')};
}

export async function lockBusiness(tx,storeId) {
  const store=(await tx.query('SELECT * FROM deltha_stores WHERE id=$1 FOR UPDATE',[storeId])).rows[0];
  if(!store) fail('Negocio no encontrado.',404);
  return store;
}
