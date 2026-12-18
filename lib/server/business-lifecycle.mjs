import {randomUUID} from 'node:crypto';
import {legacyKind,defaultServicePreferences} from '../business-model.mjs';
import {catalogProductCount} from '../catalog.mjs';
import {today} from '../shop.mjs';
import {stableJSON} from '../concurrent-edits.mjs';
import {hash} from './security.mjs';
import {audit} from './vault.mjs';
import {requireAccess} from './access.mjs';
import {fail,uuid} from './validation.mjs';
import {businessFields,businessProfile,serviceSettings,lockBusiness,validateServicePreferences,grantedCapabilities,servicesPreview} from './business-profile.mjs';

export function operationText(value,max,label,required=false) {
  if(typeof value!=='string'||value.length>max||/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value)||required&&!value.trim())
    fail('Revisá '+label+'.');
  return value.trim();
}

export async function businessImpact(tx,store) {
  const {rows:[counts]}=await tx.query(`
    SELECT
      (SELECT count(*)::int FROM deltha_orders WHERE store_id=$1 AND status='pending') AS orders,
      (SELECT count(*)::int FROM deltha_table_sessions WHERE store_id=$1 AND status='open') AS tables,
      (SELECT count(*)::int FROM deltha_kitchen_jobs WHERE store_id=$1 AND prep_status NOT IN ('served','cancelled')) AS preparation,
      (SELECT count(*)::int FROM deltha_members WHERE store_id=$1 AND active) AS members,
      (SELECT count(*)::int FROM deltha_members WHERE store_id=$1 AND active AND role='waiter') AS waiters,
      (SELECT count(*)::int FROM deltha_service_bookings WHERE store_id=$1 AND (status IN ('confirmed','attending') OR (status='pending' AND approval_expires_at>now())) AND mode='appointments') AS appointments,
      (SELECT count(*)::int FROM deltha_service_bookings WHERE store_id=$1 AND (status IN ('confirmed','attending') OR (status='pending' AND approval_expires_at>now())) AND mode='meetings') AS meetings,
      (SELECT count(*)::int FROM deltha_service_cases WHERE store_id=$1 AND (status IN ('open','waiting') OR work_status IN ('pending','in_progress'))) AS inquiries,
      (SELECT count(*)::int FROM deltha_quotes WHERE store_id=$1 AND status IN ('offered','accepted') AND valid_until>=$2) AS quotes,
      (SELECT count(*)::int FROM deltha_fiscal_customers WHERE store_id=$1) AS customers,
      (SELECT count(*)::int FROM deltha_service_professionals WHERE store_id=$1 AND active) AS professionals,
      (SELECT count(*)::int FROM deltha_service_resources WHERE store_id=$1 AND active) AS resources,
      (SELECT count(*)::int FROM deltha_service_items WHERE store_id=$1 AND active) AS services,
      (SELECT count(*)::int FROM deltha_fiscal_documents WHERE store_id=$1 AND status='pending') AS fiscal_pending,
      (SELECT count(*)::int FROM deltha_fiscal_documents WHERE store_id=$1) AS documents,
      (SELECT count(*)::int FROM deltha_sales WHERE store_id=$1) AS sales
  `,[store.id,today()]);
  const products=store.data.products||[];
  if(servicesPreview()&&process.env.DELTHA_SERVICE_OPERATIONS_PREVIEW==='true'){
    const state=(await tx.query(`SELECT
      (SELECT count(*)::int FROM deltha_service_recipes WHERE store_id=$1 AND jsonb_array_length(data->'items')>0) AS service_recipes,
      (SELECT count(*)::int FROM deltha_service_team_commissions WHERE store_id=$1 AND state='accrued') AS team_accrued`,[store.id])).rows[0];
    Object.assign(counts,state);
  }
  return {...counts,products:catalogProductCount(products),inventory:products.filter(p=>p.stock!==null&&p.stock!==undefined).length};
}

function conditionWarnings(impact,stopped,attendanceChanged=false) {
  const result=[];
  if(attendanceChanged||stopped.some(key=>['appointments','meetings','team'].includes(key))) {
    if(impact.appointments+impact.meetings) result.push('Los turnos y las reuniones confirmados conservarán sus horarios. Podés atenderlos o cancelarlos desde Agenda.');
  }
  if(stopped.includes('inquiries')&&(impact.inquiries||impact.quotes)) result.push('Las consultas, trabajos y presupuestos abiertos se conservan para completar su seguimiento.');
  if(stopped.includes('products')&&impact.orders) result.push('Los pedidos pendientes se conservan para confirmar o rechazar. La tienda dejará de recibir pedidos nuevos si dependía de esta función.');
  if(stopped.includes('team')&&(impact.members||impact.professionals)) result.push('Las personas y sus horarios se conservan. Los accesos del equipo se administran por separado.');
  if(stopped.includes('supplies')&&impact.service_recipes) result.push('Hay recetas con insumos. Para cerrar esas atenciones, reactivá Insumos o revisá la receta antes.');
  if(stopped.includes('team')&&impact.team_accrued) result.push('Las comisiones devengadas quedan disponibles en Equipo para registrar pagos.');
  if(stopped.includes('supplies')&&impact.inventory) result.push('Se conservan las existencias, lotes y compras registrados.');
  if(stopped.length&&(impact.customers||impact.services)) result.push('Las fichas de servicios y clientes se conservan.');
  return result;
}

async function preferencePreview(tx,store,input) {
  const settings=await serviceSettings(tx,store.id);
  if(!settings.preview||!settings.registered||!settings.granted.length)
    fail('La configuración de Servicios requiere una habilitación de Deltha para este negocio.',403);
  if(input.revision!==settings.revision) fail('La configuración cambió. Volvé a abrirla antes de guardar.',409,{code:'SERVICE_REVISION'});
  const preferences=validateServicePreferences(input.preferences,settings.granted,settings.preferences);
  const stopped=settings.enabled.filter(key=>!preferences.enabled.includes(key));
  const impact=await businessImpact(tx,store);
  const unpublish=store.data.businessType==='services'&&store.data.published&&stopped.includes('products');
  const warnings=conditionWarnings(impact,stopped,settings.preferences.attendance!==preferences.attendance);
  if(unpublish) warnings.push('La vidriera de productos se dejará de publicar.');
  const previewToken=hash(stableJSON({storeId:store.id,revision:settings.revision,preferences,impact,unpublish}));
  return {preferences,stopped,impact,warnings,unpublish,previewToken};
}

export async function planServicePreferences(db,storeId,input) {
  return db.transaction(async tx=>{
    const store=await lockBusiness(tx,storeId);
    await requireAccess(tx,storeId);
    return preferencePreview(tx,store,input);
  });
}

// The caller holds the store lock. The onboarding save and configuration commit share this transaction.
export async function applyServicePreferences(tx,store,user,input,{onboarding=false}={}) {
  if(onboarding) {
    const draft=(await tx.query('SELECT revision FROM deltha_service_setup WHERE store_id=$1 AND owner_id=$2',[store.id,user.id])).rows[0];
    if(input.draftRevision!==(draft?.revision||0)) fail('El asistente avanzó en otro dispositivo. Revisá el progreso guardado.',409,{code:'SERVICE_REVISION'});
  }
  const preview=await preferencePreview(tx,store,input);
  if(input.previewToken!==preview.previewToken||preview.warnings.length&&input.confirm!==true)
    fail('Revisá el impacto actualizado y confirmá antes de guardar.',409,{code:'SERVICE_IMPACT_CHANGED',preview});
  const before=await serviceSettings(tx,store.id);
  if(stableJSON(before.preferences)!==stableJSON(preview.preferences)) {
    await tx.query('UPDATE deltha_service_settings SET preferences=$1,revision=revision+1,updated_at=now() WHERE store_id=$2',
      [JSON.stringify(preview.preferences),store.id]);
    await audit(tx,user.id,'services.preferences',store.id,{storeId:store.id,before:before.preferences,after:preview.preferences,impact:preview.impact});
  }
  if(onboarding) await tx.query('DELETE FROM deltha_service_setup WHERE store_id=$1 AND owner_id=$2',[store.id,user.id]);
  return preview;
}

export async function saveServicePreferences(db,storeId,user,input) {
  return db.transaction(async tx=>{
    const store=await lockBusiness(tx,storeId);
    await requireAccess(tx,storeId);
    const preview=await applyServicePreferences(tx,store,user,input);
    if(preview.unpublish) await tx.query("UPDATE deltha_stores SET data=jsonb_set(data,'{published}','false'),revision=revision+1 WHERE id=$1",[storeId]);
    return {settings:await serviceSettings(tx,storeId),unpublished:!!preview.unpublish};
  });
}

function changeDto(row) {
  return {id:row.id,storeId:row.store_id,name:row.name,slug:row.slug,origin:row.origin,destination:row.destination,
    reason:row.reason,status:row.status,createdAt:row.created_at,reviewedAt:row.reviewed_at,reviewReason:row.review_reason};
}

export async function businessChanges(db,storeId) {
  return {changes:(await db.query(
    "SELECT * FROM deltha_business_changes WHERE store_id=$1 ORDER BY (status='pending') DESC,created_at DESC,id DESC LIMIT 30",[storeId],
  )).rows.map(changeDto)};
}

export async function requestBusinessChange(db,storeId,user,input) {
  return db.transaction(async tx=>{
    const store=await lockBusiness(tx,storeId);
    if(input.action==='withdraw') {
      if(!uuid(input.id)) fail('Elegí una solicitud válida.');
      const withdrawn=(await tx.query(
        "UPDATE deltha_business_changes SET status='withdrawn',reviewed_by=$3,reviewed_at=now() WHERE store_id=$1 AND id=$2 AND status='pending' RETURNING *",
        [storeId,input.id,user.id],
      )).rows[0];
      if(!withdrawn) fail('La solicitud ya fue revisada o no está disponible.',409);
      await audit(tx,user.id,'business.change_withdrawn',input.id,{storeId});
      return {change:changeDto(withdrawn)};
    }
    const destination=businessFields(input),origin=await businessProfile(tx,store);
    const reason=operationText(input.reason,600,'el motivo del cambio',true);
    if(origin.operatingType===destination.operatingType&&origin.industry===destination.industry) fail('Elegí un rubro o tipo distinto.');
    if(input.confirm!==true) fail('Confirmá el envío de la solicitud.');
    if((await tx.query("SELECT id FROM deltha_business_changes WHERE store_id=$1 AND status='pending'",[storeId])).rows.length)
      fail('Ya hay una solicitud pendiente de revisión.',409);
    const id=randomUUID();
    const row=(await tx.query(
      'INSERT INTO deltha_business_changes(id,store_id,requested_by,reason,origin,destination) VALUES($1,$2,$3,$4,$5,$6) RETURNING *',
      [id,storeId,user.id,reason,JSON.stringify(origin),JSON.stringify(destination)],
    )).rows[0];
    await audit(tx,user.id,'business.change_requested',id,{storeId,origin,destination,reason});
    return {change:changeDto(row)};
  });
}

export async function operatorBusinessChanges(db) {
  return {changes:(await db.query(
    "SELECT c.*,s.slug,s.data->>'name' AS name FROM deltha_business_changes c JOIN deltha_stores s ON s.id=c.store_id "+
    "ORDER BY (c.status='pending') DESC,c.created_at DESC,c.id DESC LIMIT 100",
  )).rows.map(changeDto)};
}

async function readChange(tx,id) {
  if(!uuid(id)) fail('Elegí una solicitud válida.');
  const link=(await tx.query('SELECT store_id FROM deltha_business_changes WHERE id=$1',[id])).rows[0];
  if(!link) fail('Solicitud no encontrada.',404);
  const store=await lockBusiness(tx,link.store_id);
  const row=(await tx.query('SELECT * FROM deltha_business_changes WHERE id=$1 AND store_id=$2 FOR UPDATE',[id,store.id])).rows[0];
  return {store,row};
}

async function classificationPreview(tx,store,row) {
  const [current,settings,impact]=await Promise.all([businessProfile(tx,store),serviceSettings(tx,store.id),businessImpact(tx,store)]);
  const target=row.destination,operatingChange=current.operatingType!==target.operatingType;
  const projectionChange=store.data.businessType!==legacyKind(target);
  const blockers=[];
  if(row.status!=='pending') blockers.push('La solicitud ya fue resuelta.');
  if(current.revision!==row.origin.revision||current.operatingType!==row.origin.operatingType||current.industry!==row.origin.industry)
    blockers.push('Cambió el rubro de origen. Revisá una nueva solicitud con los datos actuales.');
  if(target.operatingType==='services'&&!servicesPreview()) blockers.push('El entorno todavía no tiene habilitada la prueba de Servicios.');
  if(projectionChange&&impact.tables) blockers.push('Hay cuentas de mesa abiertas. Cerrá las cuentas antes de continuar.');
  if(projectionChange&&current.operatingType==='hospitality'&&impact.preparation)
    blockers.push('Hay comandas sin terminar. Marcá su preparación como entregada o resolvé su estado.');
  if(target.operatingType!=='hospitality'&&impact.waiters&&current.operatingType==='hospitality')
    blockers.push('Hay usuarios de salón activos. Ajustá su tarea o desactivá su acceso antes de continuar.');
  if(projectionChange&&impact.orders) blockers.push('Hay pedidos de productos pendientes. Confirmalos o rechazalos antes del cambio.');
  if(operatingChange&&impact.fiscal_pending) blockers.push('Hay comprobantes pendientes de conciliación en ARCA.');
  if(operatingChange&&(impact.appointments||impact.meetings||impact.inquiries))
    blockers.push('Hay turnos, reuniones o consultas y trabajos pendientes. Resolvelos antes del cambio.');
  if(target.operatingType==='services'&&!settings.enabled.includes('products')&&operatingChange&&impact.quotes)
    blockers.push('Hay presupuestos vigentes abiertos. Resolvelos antes de cambiar la forma de operar.');
  const unpublish=projectionChange&&store.data.published===true;
  return {id:row.id,current,target,impact,blockers,unpublish,previewToken:hash(stableJSON({
    id:row.id,status:row.status,current,target,impact,blockers,revision:store.revision,settingsRevision:settings.revision,
  }))};
}

export async function previewBusinessChange(db,id) {
  return db.transaction(async tx=>{
    const {store,row}=await readChange(tx,id);
    return classificationPreview(tx,store,row);
  });
}

export async function decideBusinessChange(db,operator,input) {
  if(!['approve','reject'].includes(input.action)||input.confirm!==true) fail('Confirmá qué decisión querés aplicar.');
  const reason=operationText(input.reason,600,'el motivo de la decisión',true);
  return db.transaction(async tx=>{
    const {store,row}=await readChange(tx,input.id);
    if(row.status!=='pending') fail('La solicitud ya fue revisada.',409);
    const diagnosis=await classificationPreview(tx,store,row);
    const approved=input.action==='approve';
    if(approved&&(diagnosis.blockers.length||input.previewToken!==diagnosis.previewToken))
      fail('Revisá el diagnóstico antes de aprobar. El negocio conserva la configuración actual.',409,{code:'BUSINESS_MIGRATION_BLOCKED',preview:diagnosis});
    let backup=null;
    if(approved) {
      const {operatingType,industry}=row.destination;
      const shop=store.data;
      backup={profile:diagnosis.current,revision:store.revision,shop:{businessType:shop.businessType,published:shop.published,
        tableOrdering:shop.tableOrdering,waiterCalls:shop.waiterCalls},settings:await serviceSettings(tx,store.id)};
      const data={...shop,businessType:legacyKind(row.destination),published:diagnosis.unpublish?false:shop.published};
      await tx.query(
        'INSERT INTO deltha_business_profiles(store_id,operating_type,industry,actor_id) VALUES($1,$2,$3,$4) '+
        'ON CONFLICT(store_id) DO UPDATE SET operating_type=$2,industry=$3,actor_id=$4,classified_at=now(),revision=deltha_business_profiles.revision+1',
        [store.id,operatingType,industry,operator.id],
      );
      if(operatingType==='services') await tx.query(
        'INSERT INTO deltha_service_settings(store_id,preferences) VALUES($1,$2) ON CONFLICT(store_id) DO NOTHING',
        [store.id,JSON.stringify(defaultServicePreferences())],
      );
      await tx.query('UPDATE deltha_stores SET data=$1,revision=revision+1 WHERE id=$2',[JSON.stringify(data),store.id]);
    }
    const updated=(await tx.query(
      'UPDATE deltha_business_changes SET status=$1,reviewed_by=$2,reviewed_at=now(),review_reason=$3,backup=$4,diagnosis=$5 WHERE id=$6 RETURNING *',
      [approved?'approved':'rejected',operator.id,reason,backup&&JSON.stringify(backup),JSON.stringify(diagnosis),row.id],
    )).rows[0];
    await audit(tx,operator.id,approved?'business.change_approved':'business.change_rejected',row.id,
      {storeId:store.id,origin:row.origin,destination:row.destination,reason});
    return {change:changeDto(updated)};
  });
}

export async function operatorServiceStore(db,slug) {
  if(typeof slug!=='string'||!/^[a-z0-9-]{3,40}$/.test(slug)) fail('Ingresá la dirección corta del negocio.');
  const store=(await db.query('SELECT id,slug,data FROM deltha_stores WHERE slug=$1',[slug])).rows[0];
  if(!store) fail('Negocio no encontrado.',404);
  return {storeId:store.id,slug:store.slug,name:store.data.name,profile:await businessProfile(db,store),settings:await serviceSettings(db,store.id)};
}

export async function changeServiceGrant(db,operator,input,{preview=false}={}) {
  if(!uuid(input.storeId)) fail('Elegí un negocio.');
  const granted=grantedCapabilities(input.granted);
  if(granted.length&&!servicesPreview()) fail('El entorno todavía no tiene habilitada la prueba de Servicios.',403);
  return db.transaction(async tx=>{
    const store=await lockBusiness(tx,input.storeId),before=await serviceSettings(tx,store.id);
    if(input.revision!==before.revision) fail('La habilitación cambió. Volvé a buscar el negocio.',409);
    const impact=await businessImpact(tx,store),stopped=before.preferences.enabled.filter(key=>!granted.includes(key));
    const warnings=conditionWarnings(impact,stopped);
    const unpublish=store.data.businessType==='services'&&store.data.published&&stopped.includes('products');
    if(unpublish) warnings.push('La vidriera de productos se dejará de publicar.');
    const previewToken=hash(stableJSON({storeId:store.id,revision:before.revision,granted,impact,unpublish}));
    if(preview) return {previewToken,impact,warnings,unpublish};
    const reason=operationText(input.reason,600,'el motivo de la habilitación',true);
    if(input.previewToken!==previewToken||input.confirm!==true) fail('Revisá el impacto y confirmá antes de aplicar los permisos.',409);
    const preferences={...before.preferences,enabled:before.preferences.enabled.filter(key=>granted.includes(key)),
      publicModes:before.preferences.publicModes.filter(key=>granted.includes(key)),
      workStyle:granted.includes('team')?before.preferences.workStyle:'solo'};
    await tx.query(
      'INSERT INTO deltha_service_settings(store_id,granted,preferences) VALUES($1,$2,$3) '+
      'ON CONFLICT(store_id) DO UPDATE SET granted=$2,preferences=$3,revision=deltha_service_settings.revision+1,updated_at=now()',
      [store.id,JSON.stringify(granted),JSON.stringify(preferences)],
    );
    if(unpublish) await tx.query("UPDATE deltha_stores SET data=jsonb_set(data,'{published}','false'),revision=revision+1 WHERE id=$1",[store.id]);
    await audit(tx,operator.id,'services.grant_changed',store.id,{storeId:store.id,before:before.granted,after:granted,preferencesBefore:before.preferences,reason,impact});
    return {settings:await serviceSettings(tx,store.id)};
  });
}
