import {zonedParts,localBoundary,shiftBookingDay} from '../booking-time.mjs';
import {readBookingSettings} from './booking-config.mjs';
import {dayRange} from './booking-availability.mjs';
import {serviceCSV} from './service-crm.mjs';
import {fail,uuid} from './validation.mjs';

const clip=(from,to,limits)=>[Math.max(from,limits[0]),Math.min(to,limits[1])];
function union(rows){
  const result=[];
  for(const span of rows.filter(([a,b])=>b>a).sort((a,b)=>a[0]-b[0])){
    const last=result.at(-1);
    if(last&&span[0]<=last[1])last[1]=Math.max(last[1],span[1]);
    else result.push([...span]);
  }
  return result;
}
const duration=spans=>union(spans).reduce((total,[a,b])=>total+b-a,0);
const intersection=(a,b)=>a.flatMap(first=>b.map(([start,end])=>clip(start,end,first)));
function subtract(intervals,stops){
  let result=union(intervals);
  for(const [from,to] of union(stops)){
    result=result.flatMap(([a,b])=>b<=from||a>=to?[[a,b]]:[[a,Math.min(b,from)],[Math.max(a,to),b]].filter(([f,t])=>t>f));
  }
  return result;
}

export function occupancyFor(date,zone,people,weekly,exceptions,bookings){
  const bounds=dayRange(date,date,zone).map(Date.parse),weekday=zonedParts(bounds[0],zone).weekday;
  const key=(row,id)=>(row.professional_id||null)===id&&!row.resource_id;
  const availability=id=>{
    const days=weekly.filter(row=>key(row,id)&&row.weekday===weekday).map(row=>[
      localBoundary(date,row.start_minute,zone),localBoundary(date,row.end_minute,zone,'end'),
    ]);
    const changes=kind=>exceptions.filter(row=>key(row,id)&&row.kind===kind).map(row=>clip(Date.parse(row.starts_at),Date.parse(row.ends_at),bounds));
    return {slots:subtract([...days,...changes('open')],changes('closed')),configured:weekly.some(row=>key(row,id))||changes('open').length>0};
  };
  const business=availability(null);
  let available=0,reserved=0;
  for(const id of people){
    const window=id?availability(id):business;
    if(!window.configured&&id||!business.configured)return null;
    const slots=id?intersection(window.slots,business.slots):business.slots;
    available+=duration(slots);
    const taken=bookings.filter(row=>(row.professional_id||null)===id).map(row=>[
      Date.parse(row.occupied_from||row.starts_at),Date.parse(row.occupied_until||row.ends_at),
    ]);
    reserved+=duration(intersection(taken,slots));
  }
  return available?{availableMinutes:Math.round(available/60000),reservedMinutes:Math.round(reserved/60000),rate:Math.round(reserved/available*100)}:null;
}

export async function dailyServiceReport(db,storeId,settings){
  const {rules:{timezone:zone}}=await readBookingSettings(db,storeId),date=zonedParts(Date.now(),zone).date;
  const start=shiftBookingDay(date,-29),[from,to]=dayRange(date,date,zone),[monthFrom]=dayRange(start,date,zone);
  const [bookings,weekly,exceptions,team,cases,quoteFunnel,conversion,reply,clients,finances,top,low]=await Promise.all([
    db.query(`SELECT professional_id,service_id,mode,status,starts_at,ends_at,occupied_from,occupied_until FROM deltha_service_bookings
      WHERE store_id=$1 AND starts_at<$3 AND ends_at>$2 AND status IN ('confirmed','attending','completed','absent')`,[storeId,from,to]),
    db.query('SELECT * FROM deltha_service_availability WHERE store_id=$1 AND active AND resource_id IS NULL',[storeId]),
    db.query('SELECT * FROM deltha_booking_exceptions WHERE store_id=$1 AND active AND starts_at<$3 AND ends_at>$2 AND resource_id IS NULL',[storeId,from,to]),
    settings.enabled.includes('team')?db.query(`SELECT p.id,p.member_id=s.owner_id AS owner FROM deltha_service_professionals p JOIN deltha_stores s ON s.id=p.store_id
      LEFT JOIN deltha_members m ON m.store_id=p.store_id AND m.user_id=p.member_id AND m.active
      WHERE p.store_id=$1 AND p.active AND (p.member_id IS NULL OR p.member_id=s.owner_id OR m.user_id IS NOT NULL)`,[storeId]):{rows:[]},
    db.query(`SELECT count(*) FILTER(WHERE parent_case_id IS NULL AND created_at >= $2 AND created_at < $3)::int AS new,
      count(*) FILTER(WHERE parent_case_id IS NULL AND status IN ('open','waiting') AND archived_at IS NULL)::int AS pending,
      count(*) FILTER(WHERE work_status IN ('pending','in_progress'))::int AS work FROM deltha_service_cases WHERE store_id=$1`,[storeId,from,to]),
    db.query(`SELECT count(*)::int AS offered,count(*) FILTER(WHERE q.status IN ('accepted','converted') OR q.data ? 'acceptedOn')::int AS accepted
      FROM deltha_service_case_quotes v JOIN deltha_quotes q ON v.store_id=q.store_id AND v.quote_id=q.id
      WHERE v.store_id=$1 AND v.shared_at >= $2 AND v.shared_at < $3`,[storeId,monthFrom,to]),
    db.query(`WITH sold AS (
      SELECT DISTINCT coalesce(child.parent_case_id,child.id) AS id FROM deltha_service_cases child
      JOIN deltha_service_closures c ON c.store_id=child.store_id AND c.case_id=child.id
      JOIN deltha_sales s ON s.store_id=c.store_id AND s.id=c.sale_id AND s.data->>'status'<>'void'
      WHERE child.store_id=$1)
      SELECT count(*)::int AS inquiries,count(sold.id)::int AS sales FROM deltha_service_cases c LEFT JOIN sold ON sold.id=c.id
      WHERE c.store_id=$1 AND c.parent_case_id IS NULL AND c.created_at >= $2 AND c.created_at < $3`,[storeId,monthFrom,to]),
    db.query(`SELECT avg(extract(epoch FROM (e.first_response-c.created_at))/60)::float AS minutes,count(*)::int AS count
      FROM deltha_service_cases c JOIN LATERAL (SELECT min(created_at) AS first_response FROM deltha_service_case_events e
        WHERE e.store_id=c.store_id AND e.case_id=c.id AND e.kind IN ('reply','ask') AND e.data->>'author'='business') e ON e.first_response IS NOT NULL
      WHERE c.store_id=$1 AND c.parent_case_id IS NULL AND c.created_at>=$2 AND c.created_at<$3`,[storeId,monthFrom,to]),
    db.query('SELECT count(*)::int AS count FROM deltha_fiscal_customers WHERE store_id=$1 AND created_at >= $2 AND created_at < $3',[storeId,from,to]),
    db.query(`SELECT
       (SELECT coalesce(sum((s.data->>'totalCents')::bigint),0) FROM deltha_sales s JOIN deltha_service_closures c ON c.store_id=s.store_id AND c.sale_id=s.id
        WHERE s.store_id=$1 AND s.data->>'status'='paid' AND c.created_at >= $2 AND c.created_at < $3)::text AS paid,
       (SELECT coalesce(sum((r.data->>'amountCents')::bigint),0) FROM deltha_account_receipts r JOIN deltha_service_closures c ON c.store_id=r.store_id AND c.sale_id=r.sale_id
        WHERE r.store_id=$1 AND r.reversal IS NULL AND r.created_at >= $2 AND r.created_at < $3)::text AS receipts,
       (SELECT coalesce(sum(a.total_cents-a.collected_cents),0) FROM deltha_sale_accounts a JOIN deltha_service_closures c ON c.store_id=a.store_id AND c.sale_id=a.sale_id
        WHERE a.store_id=$1 AND a.status='active')::text AS outstanding,
       (SELECT sum((c.data->>'marginCents')::bigint) FROM deltha_service_closures c JOIN deltha_sales s ON s.store_id=c.store_id AND s.id=c.sale_id
        WHERE c.store_id=$1 AND s.data->>'status'<>'void' AND c.created_at >= $2 AND c.created_at < $3
        HAVING count(*)=count(c.data->>'marginCents') AND count(*)>0)::text AS margin`,[storeId,from,to]),
    db.query(`SELECT i.id,i.data->>'name' AS name,count(*)::int AS requests FROM
      (SELECT service_id FROM deltha_service_bookings WHERE store_id=$1 AND starts_at >= $2 AND starts_at < $3
         AND status IN ('confirmed','attending','completed','absent')
       UNION ALL SELECT service_id FROM deltha_service_cases WHERE store_id=$1 AND created_at >= $2 AND created_at < $3
         AND parent_case_id IS NULL AND status<>'cancelled') AS q JOIN deltha_service_items i ON i.store_id=$1 AND i.id=q.service_id
      GROUP BY i.id,i.data->>'name' ORDER BY requests DESC,name LIMIT 8`,[storeId,monthFrom,to]),
    settings.enabled.includes('supplies')?db.query(`SELECT count(*)::int AS count FROM deltha_service_supplies WHERE store_id=$1 AND active
      AND (quantity<=low_at OR maintenance_on<=$2::date)`,[storeId,date]):{rows:[{count:0}]},
  ]);
  const roster=team.rows.map(row=>row.id);
  // The owner resource remains visible when no professional roster has been configured.
  if(!roster.length)roster.push(null);
  const f=finances.rows[0],funnel=quoteFunnel.rows[0];
  return {date,zone,appointments:bookings.rows.filter(b=>b.mode==='appointments').length,meetings:bookings.rows.filter(b=>b.mode==='meetings').length,
    cases:cases.rows[0],clients:clients.rows[0].count,collected:Number(f.paid)+Number(f.receipts),outstanding:Number(f.outstanding),
    margin:f.margin===null?null:Number(f.margin),occupancy:occupancyFor(date,zone,roster,weekly.rows,exceptions.rows,bookings.rows),
    funnel,conversion:conversion.rows[0],reply:reply.rows[0],top:top.rows,low:low.rows[0].count};
}

const exportsByKind={
  clients:{headers:['id','nombre','telefono','correo','activo'],sql:"SELECT id,name,data->>'phone',data->>'email',active FROM deltha_fiscal_customers WHERE store_id=$1"},
  services:{headers:['id','nombre','modalidades','tipo_precio','precio_centavos','duracion_minutos','activo'],sql:"SELECT id,data->>'name',data->>'modes',data->>'priceKind',data->>'priceCents',data->>'durationMinutes',active FROM deltha_service_items WHERE store_id=$1"},
  products:{headers:['id','nombre','unidad','precio_centavos','existencias','activo'],sql:"SELECT item->>'id',item->>'name',item->>'basis',item->>'priceCents',item->>'stock',item->>'active' FROM deltha_stores s CROSS JOIN LATERAL jsonb_array_elements(s.data->'products') item WHERE s.id=$1"},
  bookings:{headers:['id','cliente_id','cliente','servicio','modalidad','estado','inicio','fin','profesional_id'],sql:"SELECT id,customer_id,data->'client'->>'name',data->'service'->>'name',mode,status,starts_at::text,ends_at::text,professional_id FROM deltha_service_bookings WHERE store_id=$1"},
  inquiries:{headers:['id','cliente_id','servicio','estado','estado_trabajo','ingreso','presupuesto_id','consulta_origen_id'],sql:"SELECT id,customer_id,data->'service'->>'name',status,work_status,created_at::text,quote_id,parent_case_id FROM deltha_service_cases WHERE store_id=$1"},
  quotes:{headers:['id','numero','cliente_id','estado','total_centavos','vigente_hasta','venta_id'],sql:"SELECT id,number,data->'client'->>'id',status,data->>'totalCents',valid_until,sale_id FROM deltha_quotes WHERE store_id=$1"},
  operations:{headers:['id','turno_id','consulta_id','cliente_id','venta_id','fecha','importe_centavos','cobrado_centavos','estado_venta','costo_directo_centavos','margen_centavos'],
    sql:`SELECT c.id,c.booking_id,c.case_id,c.customer_id,c.sale_id,c.created_at::text,c.data->>'totalCents',
      CASE WHEN s.data->>'status'='paid' THEN s.data->>'totalCents' ELSE coalesce(a.collected_cents,0)::text END,s.data->>'status',
      c.data->>'directCostCents',c.data->>'marginCents' FROM deltha_service_closures c LEFT JOIN deltha_sales s ON s.store_id=c.store_id AND s.id=c.sale_id
      LEFT JOIN deltha_sale_accounts a ON a.store_id=c.store_id AND a.sale_id=c.sale_id WHERE c.store_id=$1`},
};

export async function serviceReportExport(db,storeId,params){
  const kind=params.get('kind'),client=params.get('client')||null;
  if(!Object.hasOwn(exportsByKind,kind)||client&&!uuid(client))fail('Elegí qué historial querés exportar.');
  const {headers,sql}=exportsByKind[kind],scope={
    clients:'id',bookings:'customer_id',inquiries:'customer_id',quotes:"data->'client'->>'id'",operations:'c.customer_id',
  }[kind];
  if(client&&!scope)fail('Este archivo corresponde a todo el negocio.');
  if(client&&!(await db.query('SELECT id FROM deltha_fiscal_customers WHERE store_id=$1 AND id=$2',[storeId,client])).rows[0])
    fail('Cliente no encontrado en este negocio.',404);
  const query=sql+(client?' AND ('+scope+')::text=$2':'');
  const names=headers.map((_,index)=>'column_'+index);
  const result=await db.query('SELECT * FROM ('+query+') AS data('+names.join(',')+')',client?[storeId,client]:[storeId]);
  return serviceCSV('deltha-'+kind,headers,result.rows.map(row=>names.map(name=>row[name])));
}
