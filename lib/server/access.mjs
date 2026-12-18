import {catalogProductCount,publicCatalogProducts} from '../catalog.mjs';
import {plans,planForAuthorization,TRIAL_DAYS,GRACE_DAYS} from '../plans.mjs';
import {fail} from './validation.mjs';
export async function access(db,storeId,now=new Date()){
 const store=(await db.query('SELECT created_at,suspended FROM deltha_stores WHERE id=$1',[storeId])).rows[0];if(!store)fail('Tienda no encontrada.',404);
 const paid=await currentPaidPayment(db,storeId,now);
 const trialEnd=new Date(new Date(store.created_at).getTime()+TRIAL_DAYS*86400000),paidEnd=paid?new Date(paid.period_end):null;
 let state='expired',plan=planForAuthorization(paid?.plan_id,paid?.impulso_public_products)||plans[0],validUntil=paidEnd?.toISOString()||trialEnd.toISOString();
 if(paidEnd&&paidEnd>now)state='active';else if(trialEnd>now){state='trial';plan=plans[0];validUntil=trialEnd.toISOString();}else if(paidEnd&&paid.subscription_status!=='cancelled'&&paidEnd.getTime()+GRACE_DAYS*86400000>now.getTime())state='grace';
 const manual=(await db.query('SELECT plan_id,expires_at FROM deltha_manual_access WHERE store_id=$1 AND expires_at>$2',[storeId,now.toISOString()])).rows[0];
 const manualPlan=manual&&planForAuthorization(manual.plan_id,paid?.plan_id==='impulso'&&paidEnd>now?paid.impulso_public_products:undefined);
 if(manualPlan){state='manual';plan=manualPlan;validUntil=new Date(manual.expires_at).toISOString();}
 if(store.suspended)state='suspended';return {source:manual?'manual':state==='active'?'payment':state==='trial'?'trial':'none',state,plan,validUntil,trialEnd:trialEnd.toISOString(),writable:['active','trial','grace','manual'].includes(state)};
}
export async function requireAccess(db,storeId){const info=await access(db,storeId);if(!info.writable)fail(info.state==='suspended'?'El comercio está suspendido. Contactá a Deltha.':'Tu período de acceso terminó. Elegí un plan para seguir operando. Tus datos siguen disponibles.',402,{code:'ACCESS_EXPIRED',state:info.state});return info;}
export function enforcePlan(shop,previous,plan){
 if(catalogProductCount(shop.products)>Math.max(plan.products,catalogProductCount(previous?.products||[])))fail('Llegaste al límite de productos de tu plan. Podés conservar el historial o elegir un plan mayor.',402);
 if(shop.published&&catalogProductCount(publicCatalogProducts(shop.products))>Math.max(plan.publicProducts,catalogProductCount(publicCatalogProducts(previous?.products||[]))))fail('El catálogo público supera los '+plan.publicProducts+' productos de tu plan. Desmarcá Mostrar en tienda online o elegí otro plan.',402);
 if(!plan.themes.includes(shop.theme)&&shop.theme!==previous?.theme)fail('Esa plantilla está disponible en un plan superior.',402);
 if(!plan.customDesign&&previous&&(shop.font!==previous.font||shop.background!==previous.background))fail('La tipografía y el fondo personalizados están disponibles desde Impulso.',402);
}

export const approvedPayment = "p.status='approved' AND p.refunded_cents<p.amount_cents";
export const validEntitlement = `coalesce(p.data->>'entitlementValid','true')<>'false'
 AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements_text(coalesce(p.data->'dependencies','[]'::jsonb)) d(id)
  WHERE NOT EXISTS (SELECT 1 FROM deltha_billing_payments a WHERE a.id=d.id AND a.store_id=p.store_id
   AND a.status='approved' AND a.refunded_cents<a.amount_cents))`;
export const paidPaymentOrder = "p.period_end DESC,CASE p.plan_id WHEN 'expansion' THEN 3 WHEN 'impulso' THEN 2 ELSE 1 END DESC,p.approved_at DESC";

export async function currentPaidPayment(db,storeId,now=new Date()){
 return (await db.query(`SELECT p.*,s.status AS subscription_status,s.data->'impulsoPublicProducts' AS impulso_public_products
  FROM deltha_billing_payments p JOIN deltha_subscriptions s ON s.id=p.subscription_id
  WHERE p.store_id=$1 AND ${approvedPayment} AND p.period_start<=$3 AND p.data->>'liveMode'=$2
  AND ${validEntitlement} ORDER BY ${paidPaymentOrder} LIMIT 1`,[storeId,String(!(process.env.MP_MODE==='test'&&process.env.NODE_ENV!=='production')),now.toISOString()])).rows[0]||null;
}
