import {randomUUID} from 'node:crypto';
import {measuredQuantity} from '../service-measures.mjs';
import {paymentMethods} from '../order-settings.mjs';
import {today} from '../shop.mjs';
import {insertCashMovement} from './cash.mjs';
import {lockBusiness} from './business-profile.mjs';
import {requireAccess} from './access.mjs';
import {operationText} from './business-lifecycle.mjs';
import {operationSettings} from './service-operation-access.mjs';
import {audit} from './vault.mjs';
import {requestFingerprint} from './commercial-records.mjs';
import {fail,uuid,validDate} from './validation.mjs';

const maxCents=1e10;
export const moneyValue=value=>Number.isSafeInteger(value)&&value>=0&&value<=maxCents;
export const exactCost=(amount,part,whole)=>Number((BigInt(amount)*BigInt(part)+BigInt(whole)/2n)/BigInt(whole));
const supplyView=row=>({id:row.id,name:row.name,unit:row.unit,kind:row.kind,active:row.active,quantity:Number(row.quantity),
  lowAt:Number(row.low_at),costCents:row.last_cost_cents===null?null:Number(row.last_cost_cents),
  costQuantity:row.last_cost_quantity===null?null:Number(row.last_cost_quantity),maintenanceOn:row.maintenance_on,revision:row.revision});
const permit=settings=>{if(!settings.enabled.includes('supplies'))fail('Activá Insumos desde Configuración.',409);};
const cents=value=>{if(!moneyValue(value))fail('Revisá el importe.');return value;};

export async function serviceSupplies(db,storeId,params){
  const q=(params.get('q')||'').trim(),after=params.get('after')||null,id=params.get('id')||null;
  if(q.length>100||after&&!uuid(after)||id&&!uuid(id))fail('Revisá la búsqueda de insumos.');
  if(id){
    const row=(await db.query('SELECT * FROM deltha_service_supplies WHERE store_id=$1 AND id=$2',[storeId,id])).rows[0];
    if(!row)fail('Insumo no encontrado.',404);
    const {rows}=await db.query('SELECT id,kind,delta,data,created_at FROM deltha_service_supply_movements WHERE store_id=$1 AND supply_id=$2 ORDER BY created_at DESC,id DESC LIMIT 60',[storeId,id]);
    return {supply:supplyView(row),movements:rows.map(row=>({...row,delta:Number(row.delta)}))};
  }
  const {rows}=await db.query(`SELECT * FROM deltha_service_supplies WHERE store_id=$1 AND ($2='' OR position(lower($2) in lower(name))>0)
    AND ($3::uuid IS NULL OR (lower(name),id)>(SELECT lower(name),id FROM deltha_service_supplies WHERE store_id=$1 AND id=$3))
    AND ($4::boolean OR active) ORDER BY lower(name),id LIMIT 41`,[storeId,q,after,params.get('archived')==='1']);
  return {supplies:rows.slice(0,40).map(supplyView),next:rows.length>40?rows[39].id:null};
}

export async function saveServiceSupply(db,storeId,user,input){
  const {id,kind,unit,revision}=input,name=operationText(input.name,100,'el nombre del insumo',true);
  const lowAt=measuredQuantity(input.lowAt??'0',unit,unit);
  if(!uuid(id)||!['consumable','tool'].includes(kind)||!['g','ml','unit'].includes(unit)||kind==='tool'&&unit!=='unit'||lowAt===null||
    typeof input.active!=='boolean'||!Number.isInteger(revision)||revision<0)fail('Revisá la unidad, el tipo y el mínimo de stock.');
  return db.transaction(async tx=>{
    await lockBusiness(tx,storeId);await requireAccess(tx,storeId);permit(await operationSettings(tx,storeId));
    const current=(await tx.query('SELECT * FROM deltha_service_supplies WHERE id=$1 AND store_id=$2',[id,storeId])).rows[0];
    if(current&&revision===0&&current.name===name&&current.unit===unit&&current.kind===kind&&Number(current.low_at)===lowAt&&current.active===input.active)
      return {supply:supplyView(current)};
    if(revision!==(current?.revision||0))fail('El insumo cambió. Actualizá antes de guardar.',409);
    if(current&&(current.unit!==unit||current.kind!==kind))fail('Para otra unidad o tipo cargá una nueva ficha.',409);
    if(!input.active&&!current)fail('Creá una ficha activa antes de archivarla.');
    if(current?.active&&!input.active){
      const reference=(await tx.query(`SELECT 1 FROM deltha_service_recipes r JOIN deltha_service_items s
        ON s.store_id=r.store_id AND s.id=r.service_id WHERE r.store_id=$1
        AND EXISTS(SELECT 1 FROM jsonb_array_elements(r.data->'items') AS v WHERE v->>'id'=$2) LIMIT 1`,[storeId,id])).rows[0];
      if(reference)fail('Quitá este insumo de sus recetas antes de archivarlo.',409);
    }
    const {rows:[row]}=await tx.query(`INSERT INTO deltha_service_supplies(id,store_id,name,unit,kind,low_at,active)
      VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,low_at=EXCLUDED.low_at,
      active=EXCLUDED.active,revision=deltha_service_supplies.revision+1 WHERE deltha_service_supplies.store_id=$2 RETURNING *`,
    [id,storeId,name,unit,kind,lowAt,input.active]);
    if(!row)fail('Insumo no encontrado.',404);
    await audit(tx,user.id,'service.supply_saved',id,{storeId,active:row.active});
    return {supply:supplyView(row)};
  });
}

export async function serviceSupplyMovement(db,storeId,user,input){
  const {id,requestId,kind,unit,method}=input;
  if(!uuid(id)||!uuid(requestId)||!['purchase','adjustment','maintenance'].includes(kind))fail('Elegí un movimiento de insumos.');
  const label=kind==='purchase'?'el proveedor':'el motivo';
  const description=operationText(input.description,180,label,true);
  const amount=cents(input.costCents??0);
  if(kind==='purchase'&&!amount||kind==='adjustment'&&amount)fail('Revisá el costo del movimiento.');
  if(input.costClass!=null&&(kind!=='maintenance'||!['fixed','variable'].includes(input.costClass)))fail('Elegí el tipo de gasto del mantenimiento.');
  if(input.nextOn!=null&&(!validDate(input.nextOn)||kind!=='maintenance'))fail('Elegí una fecha de mantenimiento válida.');
  const fp=requestFingerprint({id,kind,unit,quantity:input.quantity,remove:input.remove===true,description,amount,method,paid:input.paid===true,nextOn:input.nextOn||null,costClass:input.costClass||null});
  return db.transaction(async tx=>{
    const store=await lockBusiness(tx,storeId);
    const old=(await tx.query('SELECT * FROM deltha_service_supply_movements WHERE store_id=$1 AND request_id=$2',[storeId,requestId])).rows[0];
    if(old){
      if(old.fingerprint!==fp)fail('Ese movimiento ya se registró con otros datos.',409);
      return {id:old.id,reused:true};
    }
    await requireAccess(tx,storeId);permit(await operationSettings(tx,storeId));
    const supply=(await tx.query('SELECT * FROM deltha_service_supplies WHERE store_id=$1 AND id=$2 AND active',[storeId,id])).rows[0];
    if(!supply)fail('Insumo no encontrado.',404);
    if(kind==='maintenance'&&supply.kind!=='tool')fail('El mantenimiento corresponde a una herramienta.');
    const quantity=kind==='maintenance'?0:measuredQuantity(input.quantity,unit,supply.unit);
    if(quantity===null||!quantity&&kind!=='maintenance')fail('Ingresá una cantidad compatible con '+supply.unit+'.');
    const change=kind==='adjustment'&&input.remove===true?-quantity:quantity,balance=Number(supply.quantity)+change;
    if(balance<0||balance>1e9)fail('El ajuste deja las existencias fuera de rango.',409);
    let cash=null;
    const movement=randomUUID();
    if(input.paid===true&&amount){
      if(!paymentMethods(store.data).includes(method))fail('Elegí un medio de pago habilitado.');
      cash=await insertCashMovement(tx,storeId,user,{requestId:movement,fingerprint:fp,data:{
        kind:'expense',date:today(),amountCents:amount,description:(kind==='purchase'?'Compra de insumo · ':'Mantenimiento · ')+supply.name,payment:method,
        source:'service-inventory',costClass:kind==='purchase'?'variable':input.costClass==='variable'?'variable':'fixed',
      }});
    }
    const data={description,amountCents:amount,paid:!!cash,balance,unit:supply.unit,nextOn:input.nextOn||null};
    await tx.query(`UPDATE deltha_service_supplies SET quantity=$3,revision=revision+1,
      last_cost_cents=CASE WHEN $4='purchase' THEN $5 ELSE last_cost_cents END,last_cost_quantity=CASE WHEN $4='purchase' THEN $6 ELSE last_cost_quantity END,
      maintenance_on=CASE WHEN $4='maintenance' THEN $7::date ELSE maintenance_on END WHERE store_id=$1 AND id=$2`,
    [storeId,id,balance,kind,amount,quantity,input.nextOn||null]);
    await tx.query(`INSERT INTO deltha_service_supply_movements(id,store_id,supply_id,request_id,fingerprint,kind,delta,data,cash_id,actor_id)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,[movement,storeId,id,requestId,fp,kind,change,JSON.stringify(data),cash?.id||null,user.id]);
    await audit(tx,user.id,'service.supply_'+kind,movement,{storeId,supplyId:id});
    return {id:movement,reused:false};
  });
}

export function commissionRule(input){
  if(input==null)return null;
  if(input.kind==='percent'&&Number.isSafeInteger(input.value)&&input.value>=0&&input.value<=10000||
    input.kind==='fixed'&&moneyValue(input.value))return {kind:input.kind,value:input.value};
  fail('Revisá la comisión del equipo.');
}

export async function recipeFor(db,storeId,serviceId){
  const row=(await db.query('SELECT data,revision FROM deltha_service_recipes WHERE store_id=$1 AND service_id=$2',[storeId,serviceId])).rows[0];
  return row?{...row.data,revision:row.revision}:{items:[],extraCostCents:null,commission:null,revision:0};
}
export async function saveServiceRecipe(db,storeId,user,input){
  const {serviceId,items,revision}=input;
  if(!uuid(serviceId)||!Array.isArray(items)||items.length>100||new Set(items.map(item=>item?.id)).size!==items.length||
    !items.every(item=>uuid(item?.id)))fail('Elegí insumos distintos para la receta.');
  const other=input.extraCostCents===null?null:cents(input.extraCostCents);
  const commission=commissionRule(input.commission);
  return db.transaction(async tx=>{
    await lockBusiness(tx,storeId);await requireAccess(tx,storeId);const settings=await operationSettings(tx,storeId);
    if(items.length)permit(settings);
    if(commission&&!settings.enabled.includes('team'))fail('Activá Equipo para configurar comisiones.',409);
    if(!(await tx.query('SELECT id FROM deltha_service_items WHERE store_id=$1 AND id=$2 AND active',[storeId,serviceId])).rows[0])fail('Servicio no encontrado.',404);
    const old=await recipeFor(tx,storeId,serviceId);
    if(old.revision!==revision)fail('La receta cambió. Actualizá antes de guardar.',409);
    const supplies=(await tx.query('SELECT * FROM deltha_service_supplies WHERE store_id=$1 AND active AND id=ANY($2::uuid[])',[storeId,items.map(x=>x.id)])).rows;
    const list=items.map(item=>{
      const supply=supplies.find(row=>row.id===item.id),quantity=supply&&measuredQuantity(item.quantity,item.unit,supply.unit);
      if(!supply||supply.kind!=='consumable'||!quantity)fail('Elegí un consumible activo y una cantidad compatible.');
      return {id:supply.id,quantity,unit:supply.unit};
    });
    await tx.query(`INSERT INTO deltha_service_recipes(store_id,service_id,data) VALUES($1,$2,$3)
      ON CONFLICT(store_id,service_id) DO UPDATE SET data=EXCLUDED.data,revision=deltha_service_recipes.revision+1`,
    [storeId,serviceId,JSON.stringify({items:list,extraCostCents:other,commission})]);
    await audit(tx,user.id,'service.recipe_saved',serviceId,{storeId});
    return recipeFor(tx,storeId,serviceId);
  });
}

export async function serviceConsumption(db,storeId,recipe,input,enabled){
  if(input===undefined)input={};
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length>recipe.items.length)fail('Revisá el consumo real.');
  if(recipe.items.length&&!enabled)fail('La receta usa insumos. Reactivá Insumos o actualizá la receta antes de cerrar.',409);
  const expected=new Set(recipe.items.map(item=>item.id));
  if(Object.keys(input).some(id=>!expected.has(id)))fail('La receta cambió. Volvé a revisar los insumos.',409);
  if(!recipe.items.length)return [];
  const {rows}=await db.query('SELECT * FROM deltha_service_supplies WHERE store_id=$1 AND id=ANY($2::uuid[]) AND active',[storeId,[...expected]]);
  return recipe.items.map(item=>{
    const supply=rows.find(row=>row.id===item.id),actual=input[item.id];
    if(!supply||supply.kind!=='consumable'||supply.unit!==item.unit)fail('Revisá un insumo de esta receta.',409);
    const quantity=actual===undefined?item.quantity:measuredQuantity(actual.quantity,actual.unit,supply.unit);
    if(quantity===null||quantity>Number(supply.quantity))fail('Existencias insuficientes de '+supply.name+'.',409);
    const cost=quantity===0?0:supply.last_cost_cents===null?null:exactCost(supply.last_cost_cents,quantity,supply.last_cost_quantity);
    if(cost!==null&&!moneyValue(cost))fail('El costo de '+supply.name+' supera el importe permitido.');
    return {id:item.id,name:supply.name,quantity,unit:item.unit,estimated:item.quantity,costCents:cost,revision:supply.revision};
  });
}

export async function recordConsumption(tx,storeId,user,closureId,items){
  for(const item of items){
    if(!item.quantity)continue;
    const {rows:[saved]}=await tx.query(`UPDATE deltha_service_supplies SET quantity=quantity-$3,revision=revision+1
      WHERE store_id=$1 AND id=$2 AND quantity>=$3 AND revision=$4 RETURNING quantity`,[storeId,item.id,item.quantity,item.revision]);
    if(!saved)fail('Cambiaron las existencias. Volvé a revisar el consumo.',409);
    const id=randomUUID();
    await tx.query(`INSERT INTO deltha_service_supply_movements(id,store_id,supply_id,closure_id,request_id,fingerprint,kind,delta,data,actor_id)
      VALUES($1,$2,$3,$4,$1,$5,'consumption',$6,$7,$8)`,[id,storeId,item.id,closureId,requestFingerprint(item),-item.quantity,
      JSON.stringify({...item,balance:Number(saved.quantity)}),user.id]);
  }
}
