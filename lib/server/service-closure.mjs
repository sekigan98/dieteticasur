import {randomUUID} from 'node:crypto';
import {anonymousBuyer,fiscalAmounts} from '../fiscal.mjs';
import {calculateManualItems} from '../manual-sales.mjs';
import {paymentParts} from '../payments.mjs';
import {paymentMethods} from '../order-settings.mjs';
import {zonedParts} from '../booking-time.mjs';
import {lineTotal,today} from '../shop.mjs';
import {stableJSON} from '../concurrent-edits.mjs';
import {lockBusiness,sharedBusinessTools} from './business-profile.mjs';
import {operationSettings} from './service-operation-access.mjs';
import {requireAccess} from './access.mjs';
import {readBookingSettings} from './booking-config.mjs';
import {captureBookingNotice} from './service-notice-plans.mjs';
import {addInquiryEvent} from './inquiry-history.mjs';
import {caseQuoteEvent,quoteCaseLink} from './inquiry-quotes.mjs';
import {calculateSale} from './commerce.mjs';
import {activeReservations} from './reservations.mjs';
import {saveAccountReceipt} from './commercial-accounts.mjs';
import {attachDrawer} from './drawers.mjs';
import {fiscalCustomer} from './fiscal-customers.mjs';
import {fiscalProfile} from './fiscal.mjs';
import {exactCost,moneyValue,recipeFor,recordConsumption,serviceConsumption} from './service-inventory.mjs';
import {limitedText} from './commercial-records.mjs';
import {hash} from './security.mjs';
import {fail,uuid,validDate} from './validation.mjs';
import {audit} from './vault.mjs';

const fingerprint=value=>hash(stableJSON(value));
const safeKinds=['booking','case'];
const buyerOf=c=>c?.documentType&&c.documentType!==99?{
  name:c.name,document:c.document,documentType:c.documentType,address:c.address,vatCondition:c.vatCondition,
}:{...anonymousBuyer(),name:c.name,address:c.address||'NR'};
const isPending="(status IN ('confirmed','attending') OR status='pending' AND approval_expires_at>now())";
const closureScope=kind=>kind==='booking'?'booking_id=$2':'case_id=$2 AND booking_id IS NULL';

async function completedOperation(db,storeId,kind,id){
  const {rows:[row]}=await db.query(`SELECT c.*,s.data AS sale,a.collected_cents FROM deltha_service_closures c
    LEFT JOIN deltha_sales s ON s.store_id=c.store_id AND s.id=c.sale_id
    LEFT JOIN deltha_sale_accounts a ON a.store_id=c.store_id AND a.sale_id=c.sale_id
    WHERE c.store_id=$1 AND ${kind==='booking'?'c.booking_id=$2':'c.case_id=$2 AND c.booking_id IS NULL'}`,[storeId,id]);
  if(!row)return null;
  return {id:row.id,data:row.data,sale:row.sale,receivedCents:row.sale?.status==='void'?0:
    row.collected_cents===null?row.sale?.totalCents||0:Number(row.collected_cents)};
}

async function sourceRow(db,storeId,kind,id){
  if(!safeKinds.includes(kind)||!uuid(id))fail('Elegí el turno o trabajo que querés cerrar.');
  const table=kind==='booking'?'deltha_service_bookings':'deltha_service_cases';
  const {rows:[row]}=await db.query('SELECT * FROM '+table+' WHERE store_id=$1 AND id=$2',[storeId,id]);
  if(!row)fail('La operación no está disponible en este negocio.',404);
  return row;
}

async function agreement(db,storeId,row,kind){
  if(kind==='booking'){
    const {name,priceKind,priceCents}=row.data.service;
    const proposal=row.data.source==='case_proposal';
    return {name,kind:proposal?'consult':priceKind,amount:!proposal&&priceKind==='fixed'?priceCents:null,quote:null};
  }
  const {rows:[quote]}=row.quote_id?await db.query('SELECT * FROM deltha_quotes WHERE store_id=$1 AND id=$2',[storeId,row.quote_id]):{rows:[]};
  if(quote?.status==='converted')return {quote,legacySaleId:quote.sale_id};
  if(quote?.status==='accepted'){
    const link=await quoteCaseLink(db,storeId,quote.id);
    if(link&&(link.retired_at||link.current_quote!==quote.id||link.case_id!==row.id)||quote.data.client.id!==row.customer_id)
      fail('Revisá el presupuesto aceptado y su vínculo con el cliente.',409);
    if(quote.valid_until<today()&&row.data.agreement?.quoteId!==quote.id)
      return {name:row.data.service.name,kind:'free',pendingQuote:true};
    return {name:row.data.service.name,kind:'quote',amount:quote.data.totalCents,quote,link};
  }
  return {name:row.data.service.name,kind:'free',amount:null,quote:null,
    pendingQuote:quote?.status==='offered'||!!row.data.agreement?.quoteId||!!quote?.data.amendment?.original};
}

function assertCompletable(row,kind){
  if(kind==='booking'&&(!['attending','confirmed'].includes(row.status)||Date.parse(row.starts_at)>Date.now()))
    fail('Solo podés cerrar un turno que empezó o que ya está realizado.',409);
  if(kind==='case'&&(row.archived_at||!['open','waiting'].includes(row.status)||row.work_status==='cancelled'))
    fail('La consulta o el trabajo ya está cerrado.',409);
}

async function properties(db,store,row,kind){
  const settings=await operationSettings(db,store.id),terms=await agreement(db,store.id,row,kind);
  const recipe=await recipeFor(db,store.id,row.service_id);
  const zone=(await readBookingSettings(db,store.id)).rules.timezone;
  const from=kind==='booking'?zonedParts(row.starts_at,zone).date:zonedParts(row.created_at,zone).date;
  const date=zonedParts(Date.now(),zone).date;
  const fiscal=(await fiscalProfile(db,store.id,'production'))||(await fiscalProfile(db,store.id,'homologation'));
  const professionalId=row.professional_id||row.assigned_professional_id||null;
  const person=professionalId?(await db.query(`SELECT p.name,r.data AS rules FROM deltha_service_professionals p
    LEFT JOIN deltha_service_team_rules r ON p.store_id=r.store_id AND p.id=r.professional_id WHERE p.store_id=$1 AND p.id=$2`,
  [store.id,professionalId])).rows[0]:null;
  const client=await fiscalCustomer(db,store.id,row.customer_id,{includeArchived:true});
  const retail=(await sharedBusinessTools(db,store.id,store.data.businessType)).retail;
  return {settings,terms,recipe,from,date,fiscal,person,professionalId,client,retail};
}

export async function serviceClosureContext(db,storeId,kind,id){
  const row=await sourceRow(db,storeId,kind,id);
  const current=await completedOperation(db,storeId,kind,id);
  if(current)return {current};
  const store=(await db.query('SELECT * FROM deltha_stores WHERE id=$1',[storeId])).rows[0];
  const details=await properties(db,store,row,kind);
  const {terms,recipe,from,date,fiscal,client,person,settings,retail}=details;
  if(terms.legacySaleId){
    const saved=(await db.query('SELECT data FROM deltha_sales WHERE store_id=$1 AND id=$2',[storeId,terms.legacySaleId])).rows[0];
    return {current:{sale:saved?.data??null,legacy:true}};
  }
  if(kind==='booking'&&row.status==='completed'||kind==='case'&&row.status==='closed')return {current:{sale:null,legacy:true}};
  assertCompletable(row,kind);
  const supplies=recipe.items.length?(await db.query('SELECT id,name,quantity FROM deltha_service_supplies WHERE store_id=$1 AND id=ANY($2::uuid[])',
    [storeId,recipe.items.map(item=>item.id)])).rows:[];
  return {id,kind,revision:row.revision,customer:client.name,service:terms.name,priceKind:terms.kind,priceCents:terms.amount,
    quote:terms.quote?{number:terms.quote.number,id:terms.quote.id,items:terms.quote.data.items.map(({name,quantity,totalCents})=>({name,quantity,totalCents}))}:null,
    pendingQuote:!!terms.pendingQuote,professional:person?.name||null,period:{from,to:date,due:date},vatStatus:fiscal?.vatStatus||null,
    canAddExtras:!(kind==='case'&&row.customer_user_id),allowConsumption:settings.enabled.includes('supplies'),
    recipe:(kind==='case'&&!terms.quote&&row.work_status==='none'?[]:recipe.items).map(item=>({...item,name:supplies.find(s=>s.id===item.id)?.name||'Insumo',stock:Number(supplies.find(s=>s.id===item.id)?.quantity||0)})),
    methods:paymentMethods(store.data),products:retail?store.data.products.filter(p=>p.active).map(({id,name,basis,baseGrams,priceCents})=>({id,name,basis,baseGrams,priceCents})):[],
  };
}

function paymentsFor(input,total,methods){
  const supplied=input.payments??[];
  if(!Array.isArray(supplied)||supplied.length>methods.length||supplied.some(part=>!part||!moneyValue(part.amountCents)))
    fail('Revisá los importes cobrados.');
  const received=supplied.reduce((sum,p)=>sum+p.amountCents,0);
  if(received>total||received===0&&supplied.length)fail('El cobro supera el total o contiene un importe vacío.');
  try{return received?paymentParts({payments:supplied},received,methods):[];}catch(error){fail(error.message);}
}
function saleLines(shop,input,terms,vatStatus,kind,retail){
  const items=input.products??[],extras=input.extras??[];
  if(!Array.isArray(items)||!Array.isArray(extras)||items.length+extras.length>98||
    items.some(item=>!uuid(item?.productId)||!Number.isInteger(item.quantity))||extras.some(item=>![1,2].includes(item?.concept)))
    fail('Revisá los extras y productos agregados.');
  const base=terms.quote?.data.items||[];
  if(input.withoutCharge===true&&(base.length||terms.kind==='fixed'||items.length||extras.length||input.priceCents!=null))
    fail('El cierre sin cobro no admite importes acordados ni productos.',409);
  if(terms.pendingQuote)fail('Resolvé el presupuesto enviado antes de cerrar el trabajo.',409);
  if(terms.kind==='quote'&&input.priceCents!=null||terms.kind==='fixed'&&input.priceCents!=null||
    kind==='case'&&!terms.quote&&(input.priceCents!=null||items.length||extras.length))
    fail('El precio de un trabajo sale de un presupuesto aceptado.',409);
  let price=terms.kind==='fixed'?terms.amount:input.priceCents??null;
  if(price!==null&&(!moneyValue(price)||price===0))fail('Ingresá un importe mayor que cero o elegí cerrar sin cobro.');
  if(price===null&&!base.length&&!extras.length&&!items.length&&terms.kind!=='free'&&input.withoutCharge!==true)
    fail('Indicá el importe acordado o confirmá que la atención fue sin cargo.');
  const addedLines=[...(price===null?[]:[{description:terms.name,quantity:1,priceCents:price,vatId:input.vatId,concept:2}]),...extras];
  let manual;
  try{manual=addedLines.length?calculateManualItems(addedLines,vatStatus).items:[];}catch(error){fail(error.message);}
  const freeLines=[...base.filter(item=>item.manual).map(item=>({...item,concept:item.concept||2})),...manual.map((item,index)=>({
    ...item,productId:'service-extra-'+index,concept:addedLines[index].concept,
  }))];
  const productMap=new Map(shop.products.map(p=>[p.id,p]));
  const merchandise=[...base.filter(item=>!item.manual),...items.map(item=>{
    const p=productMap.get(item.productId);
    if(!p?.active)fail('Un producto ya no está disponible.',409);
    return {productId:p.id,name:p.name,quantity:item.quantity,basis:p.basis,baseGrams:p.baseGrams,
      priceCents:p.priceCents,vatId:p.vatId??null,totalCents:lineTotal(p,item.quantity)};
  })];
  if(merchandise.length&&!retail)fail('Activá la venta de productos para registrar repuestos del catálogo.',409);
  if(vatStatus==='responsable'&&[...freeLines,...merchandise].some(item=>item.vatId==null))
    fail('Revisá el IVA de todos los conceptos y productos antes de cerrar.');
  return {freeLines,merchandise,approvalNeeded:items.length>0||extras.length>0||price!==null&&terms.kind!=='fixed'};
}

async function prepareClosure(tx,store,input,row){
  const {kind}=input,storeId=store.id;
  const {settings,terms,recipe,date,fiscal,person,professionalId,client,retail}=await properties(tx,store,row,kind);
  assertCompletable(row,kind);
  if(row.revision!==input.revision)fail('La cita o el trabajo cambió. Volvé a abrirlo.',409);
  if(terms.legacySaleId)fail('El presupuesto ya tiene una venta vinculada. Abrí esa venta para continuar.',409);
  if(kind==='case'){
    const busy=(await tx.query('SELECT id FROM deltha_service_bookings WHERE store_id=$1 AND case_id=$2 AND '+isPending+' LIMIT 1',[storeId,row.id])).rows[0];
    if(busy)fail('Completá o cancelá las citas abiertas de esta consulta antes de cerrar el trabajo.',409);
  }
  const {freeLines,merchandise,approvalNeeded}=saleLines(store.data,input,terms,fiscal?.vatStatus??null,kind,retail);
  if(approvalNeeded&&kind==='case'&&row.customer_user_id)fail('Compartí una nueva versión del presupuesto para que el cliente apruebe los cambios.',409);
  const approval=approvalNeeded?limitedText(input.approval,240,'la justificación y conformidad del cliente',{required:true}):null;
  if(approvalNeeded&&input.customerApproved!==true)fail('Confirmá que el cliente aceptó el importe y los extras.');
  const total=[...freeLines,...merchandise].reduce((sum,line)=>sum+line.totalCents,0);
  if(!moneyValue(total))fail('El importe supera el permitido.');
  const payments=paymentsFor(input,total,paymentMethods(store.data));
  const received=payments.reduce((sum,part)=>sum+part.amountCents,0),credit=received<total;
  if(credit&&(!validDate(input.dueOn)||input.dueOn<date))fail('Elegí cuándo vence el saldo.');
  const consumption=(!total&&input.withoutConsumption===true||kind==='case'&&!terms.quote&&row.work_status==='none')?
    []:await serviceConsumption(tx,storeId,recipe,input.consumption,settings.enabled.includes('supplies'));
  if(kind==='case'&&!terms.quote&&row.work_status==='none'&&Object.keys(input.consumption||{}).length)
    fail('El cierre de una consulta preliminar no admite consumos.');
  const stock=merchandise.length?await activeReservations(tx,storeId):[];
  const computed=total?calculateSale(store.data,{items:merchandise,customer:client.name,notes:'',
    payments,expectedTotalCents:total},{priced:merchandise.length?{items:merchandise}:null,quotedItems:merchandise,
    additionalItems:freeLines,reservations:stock,onAccount:credit}):null;
  const sale=computed?.sale||null;
  if(sale){
    const quoted=new Map(merchandise.map(item=>[item.productId,item]));
    sale.items=sale.items.map(item=>quoted.has(item.productId)?{...item,concept:1,vatId:quoted.get(item.productId).vatId}:item);
    sale.date=date;sale.customerId=client.id;sale.fiscalBuyer=buyerOf(terms.quote?.data.client||client);
    if(terms.quote)sale.quoteId=terms.quote.id;
  }
  const hasServices=sale?.items.some(item=>item.concept===2),hasProducts=sale?.items.some(item=>item.concept===1);
  const concept=hasServices?(hasProducts?3:2):sale?1:null;
  let period=null;
  if(hasServices){
    const {from,to}=input.period||{};
    const due=credit?input.dueOn:date;
    if(!validDate(from)||!validDate(to)||from>to||to>date||due<to)fail('Elegí el período de la prestación realizada.');
    period={from,to,due};
  }
  const appliedRule=person?.rules?.commission??recipe.commission;
  const amount=professionalId&&sale&&appliedRule?(appliedRule.kind==='fixed'?appliedRule.value:
    exactCost(appliedRule.value,sale.items.filter(item=>item.concept===2).reduce((sum,item)=>sum+item.totalCents,0),10000)):0;
  const commission=amount&&hasServices?{basis:'service-gross',amountCents:amount,rule:appliedRule,professional:person.name}:null;
  const knownProductCost=(sale?.items.filter(item=>item.productId&&item.concept===1&&!item.manual)||[]).map(item=>item.costTotalCents);
  const manualProduct=sale?.items.some(item=>item.manual&&item.concept===1);
  const directPieces=[...knownProductCost,...consumption.map(item=>item.costCents),
    ...(hasServices||!sale&&row.work_status!=='none'?[recipe.extraCostCents]:[]),...(manualProduct?[null]:[])];
  const directCost=directPieces.some(value=>value==null)?null:directPieces.reduce((sum,value)=>sum+value,0);
  const vatCents=sale&&fiscal?.vatStatus?fiscalAmounts(sale.items,fiscal.vatStatus).amounts.vatCents:null;
  const netRevenueCents=vatCents===null?null:total-vatCents;
  const margin=netRevenueCents===null||directCost===null?null:netRevenueCents-directCost-(commission?.amountCents||0);
  const summary={service:terms.name,customer:client.name,totalCents:total,receivedCents:received,remainingCents:total-received,
    items:sale?.items??[],consumption,commission,directCostCents:directCost,netRevenueCents,marginCents:margin,
    quote:terms.quote?{id:terms.quote.id,number:terms.quote.number,acceptedOn:terms.quote.data.acceptedOn||null,revision:terms.quote.revision}:null,
    approval,concept,period,dueOn:credit?input.dueOn:null,closedOn:date,professional:person?.name||row.data.professional||null};
  const token=fingerprint({storeId,source:row.id,revision:row.revision,recipeRevision:recipe.revision,summary,
    stockEffects:sale?.stockEffects||[],payments,customer:client.revision});
  return {summary,token,terms,sale,catalog:computed?.catalog,payments,professionalId};
}

export async function previewServiceClosure(db,storeId,input){
  return db.transaction(async tx=>{
    const store=await lockBusiness(tx,storeId);
    await requireAccess(tx,storeId);
    const row=await sourceRow(tx,storeId,input.kind,input.id);
    const current=await completedOperation(tx,storeId,input.kind,row.id);
    if(current)return {current};
    const {summary,token}=await prepareClosure(tx,store,input,row);
    return {summary,token};
  });
}

export async function closeServiceOperation(db,storeId,user,input){
  if(!uuid(input.requestId)||input.confirm!==true||typeof input.token!=='string')fail('Revisá y confirmá el cierre.');
  const fp=fingerprint(input);
  return db.transaction(async tx=>{
    const store=await lockBusiness(tx,storeId);
    await operationSettings(tx,storeId);
    const row=await sourceRow(tx,storeId,input.kind,input.id),isBooking=input.kind==='booking';
    const {rows:[prior]}=await tx.query('SELECT * FROM deltha_service_closures WHERE store_id=$1 AND request_id=$2',[storeId,input.requestId]);
    if(prior){
      if(prior.fingerprint!==fp)fail('Este intento ya cerró una atención con otros datos.',409);
      return {current:await completedOperation(tx,storeId,input.kind,row.id),reused:true};
    }
    if((await tx.query('SELECT id FROM deltha_service_closures WHERE store_id=$1 AND '+closureScope(input.kind),[storeId,row.id])).rows[0])
      fail('Esta atención ya se cerró. Volvé a abrirla para consultar la venta.',409);
    await requireAccess(tx,storeId);
    const {summary,token,terms,sale,catalog,payments,professionalId}=await prepareClosure(tx,store,input,row);
    if(token!==input.token)fail('Cambiaron las condiciones, importes o existencias. Volvé a revisar el cierre.',409);
    const id=randomUUID();
    if(sale){
      sale.serviceOperation={id,concept:summary.concept,period:summary.period};
      // The sales ledger owns the merchandise effects. Physical consumables are recorded below.
      if(sale.stockEffects.length)await tx.query('UPDATE deltha_stores SET data=$2,revision=revision+1 WHERE id=$1',[storeId,JSON.stringify(catalog)]);
      await tx.query('INSERT INTO deltha_sales(id,store_id,request_id,fingerprint,data) VALUES($1,$2,$3,$4,$5)',
        [sale.id,storeId,randomUUID(),fp,JSON.stringify(sale)]);
      await attachDrawer(tx,storeId,sale.id,user);
      if(sale.status==='credit'){
        await tx.query('INSERT INTO deltha_sale_accounts(sale_id,store_id,customer_id,due_on,total_cents) VALUES($1,$2,$3,$4,$5)',
          [sale.id,storeId,row.customer_id,summary.dueOn,sale.totalCents]);
        let remaining=sale.totalCents;
        for(const part of payments){
          await saveAccountReceipt(tx,storeId,user,{shop:store.data,sale,saleId:sale.id,amountCents:part.amountCents,payment:part.method,
            remaining,reference:'Cobro al cerrar el servicio',requestId:randomUUID(),fingerprint:fp});
          remaining-=part.amountCents;
        }
      }
    }
    await tx.query(`INSERT INTO deltha_service_closures(id,store_id,request_id,fingerprint,booking_id,case_id,quote_id,sale_id,service_id,customer_id,professional_id,actor_id,data)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,[id,storeId,input.requestId,fp,isBooking?row.id:null,isBooking?row.case_id:row.id,
      terms.quote?.id||null,sale?.id||null,row.service_id,row.customer_id,professionalId,user.id,JSON.stringify(summary)]);
    await recordConsumption(tx,storeId,user,id,summary.consumption);
    if(summary.commission)await tx.query(`INSERT INTO deltha_service_team_commissions(store_id,closure_id,professional_id,amount_cents,data)
      VALUES($1,$2,$3,$4,$5)`,[storeId,id,professionalId,summary.commission.amountCents,JSON.stringify(summary.commission)]);
    if(isBooking){
      const {rows:[changed]}=await tx.query(`UPDATE deltha_service_bookings SET status='completed',approval_expires_at=NULL,
        revision=revision+1,updated_at=now() WHERE store_id=$1 AND id=$2 RETURNING *`,[storeId,row.id]);
      await captureBookingNotice(tx,changed,'completed');
      await tx.query(`INSERT INTO deltha_booking_events(id,store_id,booking_id,actor_id,request_id,fingerprint,action,data)
        VALUES($1,$2,$3,$4,$5,$6,'status',$7)`,[randomUUID(),storeId,row.id,user.id,randomUUID(),fp,
        JSON.stringify({before:{status:row.status},after:{status:'completed'},closureId:id})]);
    }else{
      if(terms.quote){
        const {rows:[converted]}=await tx.query(`UPDATE deltha_quotes SET sale_id=$3,status='converted',conversion_fingerprint=$4,
          revision=revision+1,updated_at=now() WHERE store_id=$1 AND id=$2 AND status='accepted' AND sale_id IS NULL RETURNING *`,
        [storeId,terms.quote.id,sale.id,fp]);
        if(!converted)fail('El presupuesto ya fue procesado.',409);
        if(terms.link)await caseQuoteEvent(tx,storeId,user,terms.link,converted,'converted');
      }
      const work=row.work_status==='none'&&!terms.quote?'none':'completed';
      const caseData={...row.data};
      if(caseData.repair&&work==='completed')caseData.repair={...caseData.repair,stage:'delivered'};
      const {rows:[changed]}=await tx.query(`UPDATE deltha_service_cases SET status='closed',work_status=$3,data=$4,revision=revision+1,updated_at=now()
        WHERE store_id=$1 AND id=$2 RETURNING *`,[storeId,row.id,work,JSON.stringify(caseData)]);
      await addInquiryEvent(tx,changed,user,{kind:'closed',author:'business',visibility:'shared',message:sale?'El negocio registró la atención acordada.':'La atención quedó cerrada sin cobro.',
        notification:row.customer_user_id?{title:'La atención quedó cerrada',recipient:'customer'}:null});
    }
    await audit(tx,user.id,'service.operation_closed',id,{storeId,bookingId:isBooking?row.id:null,caseId:isBooking?row.case_id:row.id,saleId:sale?.id||null});
    return {current:await completedOperation(tx,storeId,input.kind,row.id),reused:false};
  });
}
