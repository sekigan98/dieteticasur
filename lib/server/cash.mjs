import {requireAccess} from './access.mjs';
import {dateBounds} from '../date-ranges.mjs';
import {randomUUID} from 'node:crypto';
import {uuid,validDate,fail} from './validation.mjs';
import {hash} from './security.mjs';
import {audit} from './vault.mjs';
import {today} from '../shop.mjs';
export async function insertCashMovement(tx,storeId,user,{requestId,fingerprint,data}){
 const drawer=(await tx.query("SELECT id FROM deltha_drawers WHERE store_id=$1 AND actor_id=$2 AND status='open'",[storeId,user.id])).rows[0];
 const row=(await tx.query(
  'INSERT INTO deltha_cash_movements(id,store_id,request_id,fingerprint,data,actor_id,drawer_id) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *',
  [randomUUID(),storeId,requestId,fingerprint,JSON.stringify(data),user.id,drawer?.id||null],
 )).rows[0];
 await audit(tx,user.id,'cash.created',row.id,{kind:data.kind,amountCents:data.amountCents});
 return row;
}
export async function saveCash(db,storeId,user,input){
 if(!uuid(input.requestId)||!['income','expense'].includes(input.kind)||!validDate(input.date)||!Number.isSafeInteger(input.amountCents)||input.amountCents<1||input.amountCents>1e10||typeof input.description!=='string'||!input.description.trim()||input.description.length>240)fail('Completá fecha, concepto e importe mayor que cero.');
 if(input.costClass!==undefined&&(input.kind!=='expense'||!['fixed','variable'].includes(input.costClass)))fail('Elegí si el gasto es fijo o variable.');
 const data={kind:input.kind,date:input.date,amountCents:input.amountCents,description:input.description.trim(),payment:String(input.payment||'').trim().toLowerCase()==='efectivo'?'Efectivo':String(input.payment||'').trim().slice(0,40),...(input.costClass?{costClass:input.costClass}:{})},fingerprint=hash(JSON.stringify(data));
 return db.transaction(async tx=>{await tx.query('SELECT id FROM deltha_stores WHERE id=$1 FOR UPDATE',[storeId]);const old=(await tx.query('SELECT * FROM deltha_cash_movements WHERE store_id=$1 AND request_id=$2',[storeId,input.requestId])).rows[0];if(old){if(old.fingerprint!==fingerprint)fail('Ese movimiento ya se guardó con otros datos.',409);return old;}await requireAccess(tx,storeId);return insertCashMovement(tx,storeId,user,{requestId:input.requestId,fingerprint,data});});
}
export async function voidCash(db,storeId,user,id){
 if(!uuid(id))fail('Movimiento no válido.');
 return db.transaction(async tx=>{
  await tx.query('SELECT id FROM deltha_stores WHERE id=$1 FOR UPDATE',[storeId]);
  const row=(await tx.query('SELECT status,drawer_id,data FROM deltha_cash_movements WHERE id=$1 AND store_id=$2 FOR UPDATE',[id,storeId])).rows[0];
  if(!row)fail('Movimiento no encontrado.',404);
  if(row.status==='void')return {ok:true};
  if(['service-inventory','service-team'].includes(row.data.source))fail('Este movimiento está vinculado a Servicios. Registrá la corrección desde su ficha.',409);
  if(row.data.source==='account')fail('Este movimiento pertenece a una cuenta corriente. Se conserva con su recibo.',409);
  if(row.drawer_id){
   const drawer=(await tx.query('SELECT status FROM deltha_drawers WHERE id=$1 AND store_id=$2',[row.drawer_id,storeId])).rows[0];
   if(drawer?.status==='closed')fail('La caja ya cerró. Registrá una corrección nueva para conservar el cierre.',409);
  }
  await tx.query("UPDATE deltha_cash_movements SET status='void' WHERE id=$1 AND store_id=$2",[id,storeId]);
  await audit(tx,user.id,'cash.voided',id);
  return {ok:true};
 });
}
export async function cashReport(db,storeId,{period='day',date=today(),start:from,end:to,kind='all',page=1}={}){
 if(!['all','income','expense'].includes(kind)||!validDate(date)||!Number.isSafeInteger(Number(page))||Number(page)<1||Number(page)>10000)fail('Elegí un período y filtro válidos.');
 let bounds;try{bounds=dateBounds({period,date,start:from,end:to});}catch(e){fail(e.message);}const {start,until:end}=bounds;
 const base=`WITH movements AS (SELECT id,'sale'::text AS source,'income'::text AS kind,data->>'date' AS date,(data->>'totalCents')::bigint AS amount,data->>'customer' AS description,data->>'payment' AS payment,NULL::text AS "costClass",created_at FROM deltha_sales WHERE store_id=$1 AND data->>'status'='paid' UNION ALL SELECT id,CASE WHEN data->>'source' IN ('account','service-inventory','service-team') THEN data->>'source' ELSE 'manual' END,data->>'kind',data->>'date',(data->>'amountCents')::bigint,data->>'description',data->>'payment',data->>'costClass',created_at FROM deltha_cash_movements WHERE store_id=$1 AND status='active'),filtered AS (SELECT * FROM movements WHERE date>=$2 AND date<$3)`;
 const values=[storeId,start,end],summary=(await db.query(base+` SELECT coalesce(sum(amount) FILTER(WHERE kind='income'),0)::text AS income,coalesce(sum(amount) FILTER(WHERE kind='expense'),0)::text AS expense,
 coalesce(sum(amount) FILTER(WHERE kind='expense' AND "costClass"='fixed'),0)::text AS fixed,
 coalesce(sum(amount) FILTER(WHERE kind='expense' AND "costClass"='variable'),0)::text AS variable,count(*)::int AS count FROM filtered`,values)).rows[0];
 const rows=(await db.query(base+` SELECT *,amount::text AS amount FROM filtered WHERE ($4='all' OR kind=$4) ORDER BY date DESC,created_at DESC,id DESC LIMIT 101 OFFSET $5`,[...values,kind,(Number(page)-1)*100])).rows;
 const days=(await db.query(base+` SELECT date,coalesce(sum(amount) FILTER(WHERE kind='income'),0)::text AS income,coalesce(sum(amount) FILTER(WHERE kind='expense'),0)::text AS expense FROM filtered GROUP BY date ORDER BY date DESC`,values)).rows;
 if(!Number.isSafeInteger(Number(summary.income))||!Number.isSafeInteger(Number(summary.expense)))fail('El período supera el importe que se puede mostrar con precisión. Elegí un período menor.');
 const fixedCents=Number(summary.fixed),variableCents=Number(summary.variable),expenseCents=Number(summary.expense);
 return{period,start,end:bounds.end,movements:rows.slice(0,100).map(r=>({...r,amountCents:Number(r.amount)})),hasMore:rows.length>100,page:Number(page),summary:{incomeCents:Number(summary.income),expenseCents,balanceCents:Number(summary.income)-expenseCents,count:summary.count},
  expenseCategories:{fixedCents,variableCents,unclassifiedCents:expenseCents-fixedCents-variableCents},days:days.map(d=>({date:d.date,incomeCents:Number(d.income),expenseCents:Number(d.expense)}))};
}
