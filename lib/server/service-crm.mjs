import {calendarDate} from '../booking-time.mjs';
import {csvCell} from '../csv.mjs';
import {fiscalCustomer,saveFiscalCustomer} from './fiscal-customers.mjs';
import {lockBusiness} from './business-profile.mjs';
import {operationSettings} from './service-operation-access.mjs';
import {requireAccess} from './access.mjs';
import {hash,secret} from './security.mjs';
import {audit} from './vault.mjs';
import {fail,uuid} from './validation.mjs';

const moneyJoin=`SELECT s.data->>'customerId' AS customer_id,
  CASE WHEN s.data->>'status'='paid' THEN (s.data->>'totalCents')::bigint ELSE coalesce(a.collected_cents,0) END AS collected,
  CASE WHEN a.status='active' THEN a.total_cents-a.collected_cents ELSE 0 END AS outstanding
  FROM deltha_sales s LEFT JOIN deltha_sale_accounts a ON a.store_id=s.store_id AND a.sale_id=s.id
  WHERE s.store_id=$1 AND s.data->>'status' IN ('paid','credit') AND s.data->>'customerId' IS NOT NULL`;
const stats=`WITH visits AS (
  SELECT customer_id,count(*) FILTER(WHERE status='completed')::int AS visits,
    max(starts_at) FILTER(WHERE status='completed') AS last_visit,count(*) FILTER(WHERE status='cancelled')::int AS cancelled,
    count(*) FILTER(WHERE status='absent')::int AS absent FROM deltha_service_bookings WHERE store_id=$1 GROUP BY customer_id
 ), money AS (
  SELECT customer_id,sum(collected)::text AS collected,sum(outstanding)::text AS outstanding,
    count(*) FILTER(WHERE collected>0)::int AS paid_sales FROM (${moneyJoin}) s GROUP BY customer_id
 )`;
const toMetrics=row=>{
  const collected=Number(row.collected||0),paidSales=row.paid_sales||0;
  return {visits:row.visits||0,lastVisit:row.last_visit,cancellations:row.cancelled||0,absences:row.absent||0,
    collectedCents:collected,outstandingCents:Number(row.outstanding||0),paidSales,averageCents:paidSales?Math.round(collected/paidSales):null};
};
const searchSort={name:'lower(c.name),c.id',frequency:'coalesce(v.visits,0) DESC,lower(c.name),c.id',
  spend:'coalesce(m.collected,\'0\')::bigint DESC,lower(c.name),c.id',last:'v.last_visit DESC NULLS LAST,lower(c.name),c.id'};

export async function serviceClients(db,storeId,params){
  const q=(params.get('q')||'').trim(),sort=params.get('sort')||'name',min=Number(params.get('min')||0);
  const spend=Number(params.get('spend')||0),since=params.get('since')||null,page=Number(params.get('page')||1);
  if(q.length>100||!Object.hasOwn(searchSort,sort)||!Number.isSafeInteger(min)||min<0||min>1e8||
    !Number.isSafeInteger(spend)||spend<0||since&&!calendarDate(since)||!Number.isSafeInteger(page)||page<1||page>100000)
    fail('Revisá los filtros de clientes.');
  const {rows}=await db.query(stats+`SELECT c.id,c.name,c.active,c.data->>'email' AS email,c.data->>'phone' AS phone,
    v.visits,v.last_visit,v.cancelled,v.absent,m.collected,m.outstanding,m.paid_sales FROM deltha_fiscal_customers c
    LEFT JOIN visits v ON v.customer_id=c.id LEFT JOIN money m ON m.customer_id=c.id::text
    WHERE c.store_id=$1 AND c.active=$2 AND ($3='' OR position(lower($3) in lower(concat(c.name,' ',c.data->>'email',' ',c.data->>'phone',' ',c.document_number)))>0)
    AND coalesce(v.visits,0)>=$4 AND coalesce(m.collected,'0')::bigint>=$5 AND ($6::text IS NULL OR to_char(v.last_visit AT TIME ZONE $8,'YYYY-MM-DD') >= $6)
    ORDER BY ${searchSort[sort]} LIMIT 41 OFFSET $7`,
  [storeId,params.get('archived')!=='1',q,min,spend,since,(page-1)*40,(await bookingZone(db,storeId))]);
  return {clients:rows.slice(0,40).map(row=>({id:row.id,name:row.name,active:row.active,email:row.email,phone:row.phone,...toMetrics(row)})),
    next:rows.length>40?page+1:null};
}

async function bookingZone(db,storeId){
  const {readBookingSettings}=await import('./booking-config.mjs');
  return (await readBookingSettings(db,storeId)).rules.timezone;
}

export async function serviceClientDetail(db,storeId,id){
  const client=await fiscalCustomer(db,storeId,id,{contacts:true,includeArchived:true});
  const [metrics,link,bookings,cases,quotes,sales]=await Promise.all([
    db.query(stats+`SELECT v.visits,v.last_visit,v.cancelled,v.absent,m.collected,m.outstanding,m.paid_sales
      FROM deltha_fiscal_customers c LEFT JOIN visits v ON v.customer_id=c.id LEFT JOIN money m ON m.customer_id=c.id::text
      WHERE c.store_id=$1 AND c.id=$2`,[storeId,id]),
    db.query('SELECT 1 FROM deltha_booking_customers WHERE store_id=$1 AND customer_id=$2',[storeId,id]),
    db.query(`SELECT id,starts_at,mode,status,data->'service'->>'name' AS service FROM deltha_service_bookings
      WHERE store_id=$1 AND customer_id=$2 ORDER BY starts_at DESC,id LIMIT 35`,[storeId,id]),
    db.query(`SELECT id,created_at,status,work_status,data->'service'->>'name' AS service FROM deltha_service_cases
      WHERE store_id=$1 AND customer_id=$2 ORDER BY created_at DESC,id LIMIT 35`,[storeId,id]),
    db.query(`SELECT id,number,status,valid_until,(data->>'totalCents')::bigint AS total FROM deltha_quotes
      WHERE store_id=$1 AND data->'client'->>'id'=$2 ORDER BY number DESC LIMIT 35`,[storeId,id]),
    db.query(`SELECT s.id,s.data->>'date' AS date,s.data->>'status' AS status,s.data->>'totalCents' AS total,a.collected_cents AS collected,
      s.data->>'quoteId' AS quote FROM deltha_sales s LEFT JOIN deltha_sale_accounts a ON a.store_id=s.store_id AND a.sale_id=s.id
      WHERE s.store_id=$1 AND s.data->>'customerId'=$2 ORDER BY s.created_at DESC,s.id LIMIT 35`,[storeId,id]),
  ]);
  return {client:{...client,linked:!!link.rows.length,...toMetrics(metrics.rows[0])},bookings:bookings.rows,
    cases:cases.rows,quotes:quotes.rows,sales:sales.rows,zone:await bookingZone(db,storeId)};
}

const emailKey=value=>String(value||'').trim().toLowerCase();
const phoneKey=value=>String(value||'').replace(/\D/g,'');
export async function matchingServiceContacts(db,storeId,input,id=null){
  const e=emailKey(input.email),p=phoneKey(input.phone);
  const name=typeof input.name==='string'&&!id?input.name.trim().toLowerCase():'';
  if(!e&&!p&&!name)return [];
  return (await db.query(`SELECT id,name,active FROM deltha_fiscal_customers WHERE store_id=$1 AND ($2::uuid IS NULL OR id<>$2)
    AND ($3 <> '' AND lower(data->>'email')=$3 OR $4 <> '' AND regexp_replace(coalesce(data->>'phone',''),'[^0-9]','','g')=$4
      OR $5 <> '' AND lower(name)=$5)
    ORDER BY active DESC,id LIMIT 14`,[storeId,id,e,p,name])).rows;
}

export async function saveServiceClient(db,storeId,user,input){
  return db.transaction(async tx=>{
    await lockBusiness(tx,storeId);await requireAccess(tx,storeId);await operationSettings(tx,storeId);
    if(!['archive','restore'].includes(input.action)){
      const candidates=await matchingServiceContacts(tx,storeId,input,input.id);
      const accepted=Array.isArray(input.reviewedIds)?input.reviewedIds:[];
      if(candidates.some(row=>!accepted.includes(row.id)))fail('Hay fichas con nombre, correo o teléfono en común. Revisalas antes de guardar.',409,
        {code:'CONTACT_MATCHES',candidates});
    }
    return saveFiscalCustomer(tx,storeId,user,{...input,contactOnly:input.contactOnly===true},{allowContact:true,runInTransaction:tx});
  });
}

export async function createContactLink(db,storeId,user,id){
  return db.transaction(async tx=>{
    await lockBusiness(tx,storeId);await requireAccess(tx,storeId);await operationSettings(tx,storeId);
    const customer=await fiscalCustomer(tx,storeId,id,{contacts:true});
    if(!customer.email)fail('Agregá el correo que el cliente tiene verificado en Deltha.');
    if((await tx.query('SELECT 1 FROM deltha_booking_customers WHERE store_id=$1 AND customer_id=$2',[storeId,id])).rows[0])
      fail('Esta ficha ya está vinculada.',409);
    const token=secret();
    await tx.query('DELETE FROM deltha_service_contact_links WHERE store_id=$1 AND (customer_id=$2 OR expires_at<now())',[storeId,id]);
    await tx.query("INSERT INTO deltha_service_contact_links(token_hash,store_id,customer_id,email_hash,expires_at) VALUES($1,$2,$3,$4,now()+interval '30 minutes')",
      [hash(token),storeId,id,hash(emailKey(customer.email))]);
    await audit(tx,user.id,'service.contact_link_created',id,{storeId});
    return {path:'/vincular-cliente#'+token,minutes:30};
  });
}

export async function claimServiceContact(db,user,token){
  if(!user.verified||typeof token!=='string'||!/^\p{ASCII_Hex_Digit}{64}$/u.test(token))fail('Ingresá con tu correo verificado y un enlace vigente.',403);
  const key=hash(token),emailHash=hash(emailKey(user.email));
  const {rows:[intent]}=await db.query('SELECT store_id FROM deltha_service_contact_links WHERE token_hash=$1 AND email_hash=$2 AND expires_at>now()',[key,emailHash]);
  if(!intent)fail('Ese enlace venció o no corresponde a tu correo.',404);
  return db.transaction(async tx=>{
    await lockBusiness(tx,intent.store_id);await operationSettings(tx,intent.store_id);
    const {rows:[row]}=await tx.query('SELECT * FROM deltha_service_contact_links WHERE store_id=$1 AND token_hash=$2 AND email_hash=$3 AND expires_at>now() FOR UPDATE',
      [intent.store_id,key,emailHash]);
    if(!row)fail('Ese enlace ya se usó o venció.',404);
    const customer=await fiscalCustomer(tx,row.store_id,row.customer_id,{contacts:true});
    if(hash(emailKey(customer.email))!==emailHash)fail('Pedí un enlace con el correo actualizado.',409);
    const matches=(await tx.query('SELECT customer_id,user_id FROM deltha_booking_customers WHERE store_id=$1 AND (customer_id=$2 OR user_id=$3)',
      [row.store_id,row.customer_id,user.id])).rows;
    if(matches.some(entry=>entry.customer_id!==row.customer_id||entry.user_id!==user.id))
      fail('Ya existe una ficha vinculada. Pedí al negocio que revise los registros.',409);
    await tx.query('INSERT INTO deltha_booking_customers(store_id,user_id,customer_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
      [row.store_id,user.id,row.customer_id]);
    await tx.query('DELETE FROM deltha_service_contact_links WHERE token_hash=$1',[key]);
    await audit(tx,user.id,'service.contact_link_claimed',row.customer_id,{storeId:row.store_id});
    return {linked:true};
  });
}

export function serviceCSV(name,headers,rows){
  return new Response('\uFEFF'+[headers,...rows].map(row=>row.map(csvCell).join(';')).join('\r\n'),{headers:{
    'Content-Type':'text/csv; charset=utf-8','Cache-Control':'private, no-store',
    'Content-Disposition':'attachment; filename="'+name+'.csv"',
  }});
}
