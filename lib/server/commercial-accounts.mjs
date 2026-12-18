import {randomUUID} from 'node:crypto';
import {today} from '../shop.mjs';
import {paymentMethods} from '../order-settings.mjs';
import {fiscalType} from '../fiscal-advanced.mjs';
import {fiscalProfile} from './fiscal.mjs';
import {requireAccess} from './access.mjs';
import {insertCashMovement} from './cash.mjs';
import {audit} from './vault.mjs';
import {fail,uuid} from './validation.mjs';
import {brandingFor,commercialDoc,limitedText,lockCommercialStore,nextRecordNumber,numberedRecord,requestFingerprint} from './commercial-records.mjs';

const accountDto=row=>({saleId:row.sale_id,customerId:row.customer_id,dueOn:row.due_on,status:row.status,
 name:row.name,totalCents:Number(row.total_cents),collectedCents:Number(row.collected_cents),
 remainingCents:row.status==='void'?0:Number(row.total_cents)-Number(row.collected_cents),
 ...(row.customer_balance===undefined?{}:{customerBalanceCents:Number(row.customer_balance)})});
export async function listAccounts(db,storeId,params){
 const q=(params.get('q')||'').trim(),status=params.get('status')||'open',after=params.get('before')||null;
 if(q.length>100||!['open','settled','all'].includes(status)||after&&!uuid(after))fail('Revisá los filtros de cuentas.');
 const selection=(
  "SELECT a.*,s.data->>'customer' AS name,sum(a.total_cents-a.collected_cents) OVER(PARTITION BY a.customer_id) AS customer_balance "+
  "FROM deltha_sale_accounts a JOIN deltha_sales s ON s.id=a.sale_id AND s.store_id=a.store_id "+
  "JOIN deltha_fiscal_customers c ON c.id=a.customer_id AND c.store_id=a.store_id "+
  "WHERE a.store_id=$1 AND a.status='active' "+
  "AND ($2='' OR position(lower($2) in lower(concat(c.name,' ',c.document_number,' ',s.data->>'customer')))>0)"
 );
 const rows=(await db.query(
  "SELECT * FROM ("+selection+") filtered WHERE ($3='all' OR (collected_cents<total_cents)=($3='open')) "+
  "AND ($4::uuid IS NULL OR (due_on,sale_id)>(SELECT a.due_on,a.sale_id FROM deltha_sale_accounts a WHERE a.store_id=$1 AND a.sale_id=$4)) "+
  'ORDER BY due_on,sale_id LIMIT 51',
  [storeId,q,status,after],
 )).rows;
 return {accounts:rows.slice(0,50).map(accountDto),next:rows.length>50?rows[49].sale_id:null};
}
export async function receiptsForSale(db,storeId,saleId){
 if(!uuid(saleId))fail('Cuenta inválida.');
 const account=(await db.query(
  "SELECT a.*,s.data->>'customer' AS name FROM deltha_sale_accounts a JOIN deltha_sales s ON s.id=a.sale_id AND s.store_id=a.store_id WHERE a.store_id=$1 AND a.sale_id=$2",
  [storeId,saleId],
 )).rows[0];
 if(!account)fail('Cuenta no encontrada.',404);
 const receipts=(await db.query(
  'SELECT * FROM deltha_account_receipts WHERE store_id=$1 AND sale_id=$2 ORDER BY number DESC',[storeId,saleId],
 )).rows;
 return {account:accountDto(account),receipts:receipts.map(commercialDoc)};
}
export async function collectAccount(db,storeId,user,input){
 const {saleId,requestId,amountCents,payment}=input;
 if(!uuid(saleId)||!uuid(requestId)||!Number.isSafeInteger(amountCents)||amountCents<1||amountCents>1e10)fail('Ingresá un cobro mayor que cero.');
 const reference=limitedText(input.reference,160,'la referencia del cobro');
 const fingerprint=requestFingerprint({saleId,amountCents,payment,reference});
 return db.transaction(async tx=>{
  const shop=await lockCommercialStore(tx,storeId);
  const prior=(await tx.query('SELECT * FROM deltha_account_receipts WHERE store_id=$1 AND request_id=$2',[storeId,requestId])).rows[0];
  if(prior){
   if(prior.fingerprint!==fingerprint)fail('Este cobro ya se registró con otros datos.',409);
   return commercialDoc(prior);
  }
  await requireAccess(tx,storeId);
  const a=(await tx.query(
   "SELECT a.*,s.data AS sale FROM deltha_sale_accounts a JOIN deltha_sales s ON s.id=a.sale_id AND s.store_id=a.store_id WHERE a.store_id=$1 AND a.sale_id=$2 FOR UPDATE OF a",
   [storeId,saleId],
  )).rows[0];
  if(!a)fail('Cuenta no encontrada.',404);
  const remaining=Number(a.total_cents)-Number(a.collected_cents);
  if(a.status!=='active'||a.sale.status!=='credit'||amountCents>remaining)fail('El cobro supera el saldo pendiente o la cuenta ya está cerrada.',409);
  if(!paymentMethods(shop).includes(payment))fail('Elegí un medio de cobro habilitado.');
  return saveAccountReceipt(tx,storeId,user,{shop,sale:a.sale,saleId,amountCents,payment,remaining,
   reference,requestId,fingerprint});
 });
}
export async function saveAccountReceipt(tx,storeId,user,{
 shop,sale,saleId,amountCents,payment,remaining,reference,requestId,fingerprint,
}){
  const invoice=(await tx.query(
   "SELECT type,point_of_sale,number,draft->>'date' AS date FROM deltha_fiscal_documents WHERE store_id=$1 AND sale_id=$2 AND environment='production' AND kind='invoice' AND status='authorized'",
   [storeId,saleId],
  )).rows[0];
  const fiscal=invoice?{type:fiscalType(invoice.type)?.name||'Factura',pointOfSale:invoice.point_of_sale,number:invoice.number,date:invoice.date}:null;
  const issuer=await fiscalProfile(tx,storeId,'production');
  const id=randomUUID(),date=today(),number=await nextRecordNumber(tx,storeId,'receipt');
  const data={date,amountCents,payment,reference,fiscal,remainingCents:remaining-amountCents,
   client:sale.fiscalBuyer||{name:sale.customer},branding:brandingFor(shop,issuer)};
  const cash=await insertCashMovement(tx,storeId,user,{requestId:id,fingerprint,data:{
   kind:'income',date,amountCents,description:'Cobro de cuenta · '+sale.customer,payment,source:'account',receiptId:id,
  }});
  await tx.query('UPDATE deltha_sale_accounts SET collected_cents=collected_cents+$1 WHERE store_id=$2 AND sale_id=$3',[amountCents,storeId,saleId]);
  const row=(await tx.query(
   'INSERT INTO deltha_account_receipts(id,store_id,sale_id,number,request_id,fingerprint,data,cash_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',
   [id,storeId,saleId,number,requestId,fingerprint,JSON.stringify(data),cash.id],
  )).rows[0];
  await audit(tx,user.id,'account.collected',id,{storeId,saleId,amountCents,cashId:cash.id});
  return commercialDoc(row);
}
export async function reverseCollection(db,storeId,user,input){
 if(!uuid(input.requestId)||input.confirm!==true)fail('Confirmá la corrección de este cobro.');
 const reason=limitedText(input.reason,160,'el motivo de la corrección',{required:true});
 const fingerprint=requestFingerprint({receiptId:input.id,reason});
 return db.transaction(async tx=>{
  await lockCommercialStore(tx,storeId);
  const receipt=await numberedRecord(tx,storeId,'receipt',input.id,{lock:true});
  if(receipt.reversal){
   if(receipt.reversal.requestId!==input.requestId||receipt.reversal.fingerprint!==fingerprint)fail('Este cobro ya fue revertido.',409);
   return commercialDoc(receipt);
  }
  await requireAccess(tx,storeId);
  const {amountCents,payment}=receipt.data,date=today();
  const changed=await tx.query(
   "UPDATE deltha_sale_accounts SET collected_cents=collected_cents-$1 WHERE sale_id=$2 AND store_id=$3 AND status='active' AND collected_cents>=$1 RETURNING sale_id",
   [amountCents,receipt.sale_id,storeId],
  );
  if(!changed.rows.length)fail('El saldo cambió. Actualizá la cuenta antes de corregir el cobro.',409);
  const cash=await insertCashMovement(tx,storeId,user,{requestId:randomUUID(),fingerprint,data:{
   kind:'expense',date,amountCents,payment,description:'Reversión de cobro · '+receipt.number,source:'account',receiptId:receipt.id,
  }});
  const row=(await tx.query(
   'UPDATE deltha_account_receipts SET reversal=$1,reversal_cash_id=$2 WHERE store_id=$3 AND id=$4 RETURNING *',
   [JSON.stringify({date,reason,requestId:input.requestId,fingerprint}),cash.id,storeId,receipt.id],
  )).rows[0];
  await audit(tx,user.id,'account.collection_reversed',receipt.id,{storeId,saleId:receipt.sale_id,cashId:cash.id});
  return commercialDoc(row);
 });
}
