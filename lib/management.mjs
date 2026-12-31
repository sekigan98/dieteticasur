import {mergeAccountPayments,settlementFor,currentEntryPayments} from './account-settlement.mjs';
import {applyFinanceCommand,normalizeEntry} from './finance.mjs';
import {paymentMethods} from './payments.mjs';
import {stockInfo,stockKey,mirrorStocks} from './stock.mjs';
import {purchaseStockProduct,samePurchaseStock} from './purchase-stock.mjs';

export const managementActions=['purchase','payPurchase','createAccount','collectAccount','migrateAccount','voidAccount','openDrawer','closeDrawer'];
const clean=(v,n=160)=>String(v||'').trim().slice(0,n);
function id(v){if(!/^[a-zA-Z0-9_-]{1,80}$/.test(v||''))throw Error('Identificador inválido.');return v;}
function cents(v,zero=false){if(!Number.isSafeInteger(v)||v<(zero?0:1)||v>10000000000)throw Error('Revisá el importe.');return v;}
function date(v,year){const d=new Date(v+'T12:00:00Z');if(!String(v).startsWith(year+'-')||Number.isNaN(+d)||d.toISOString().slice(0,10)!==v)throw Error('La fecha debe pertenecer al año seleccionado.');return v;}
function payment(method,settings){if(!paymentMethods(settings).some(m=>m.id===method&&m.active))throw Error('Elegí un medio de pago activo.');return method;}
export function drawerBalance(state,drawer){
 const rows=state.entries.filter(e=>!e.voided&&e.drawerId===drawer.id),unknown=rows.filter(e=>!e.credit&&!e.payments?.length&&!e.paymentMethod);
 const cash=e=>e.credit?0:currentEntryPayments(e).length?currentEntryPayments(e).filter(p=>p.method==='cash').reduce((s,p)=>s+p.grossCents,0):e.paymentMethod==='cash'?e.amountCents:0;
 const income=rows.filter(e=>e.kind!=='expense').reduce((s,e)=>s+cash(e),0),expense=rows.filter(e=>e.kind==='expense').reduce((s,e)=>s+cash(e),0);
 return{openingCents:drawer.openingCents,incomeCents:income,expenseCents:expense,expectedCents:drawer.openingCents+income-expense,unknownCount:unknown.length,entryCount:rows.length};
}
export function attachDrawer(next,previous,entryId){
 const row=next.entries.find(e=>e.id===entryId);if(!row||previous.entries.some(e=>e.id===entryId))return;
 const open=next.settings.cashEnabled&&(next.drawers||[]).find(d=>!d.closedAt&&d.date===row.date);
 if(open)row.drawerId=open.id;
}
export function guardManagementMutation(state,command){
 if(command.action==='settings'&&command.settings?.cashEnabled!==true&&(state.drawers||[]).some(d=>!d.closedAt))throw Error('Cerrá la caja abierta antes de desactivar su control.');
 const row=state.entries.find(e=>e.id===(command.entry?.id||command.id));
 if(row&&['saveEntry','voidEntry','restoreEntry'].includes(command.action)){
  if(row.credit||row.sourceType)throw Error('Este movimiento está vinculado a una compra o un fiado. Administralo desde Gestión para conservar su historial.');
  if(row.drawerId&&(state.drawers||[]).some(d=>d.id===row.drawerId&&d.closedAt))throw Error('La venta pertenece a una caja cerrada. Registrá un ajuste nuevo para conservar el cierre.');
 }
 if(['resetYear','resetAll','restore'].includes(command.action)&&(state.entries.some(e=>['account','account-sale'].includes(e.sourceType)&&e.linkYear&&e.linkYear!==state.year)||(state.accounts||[]).some(a=>a.receipts.some(r=>r.year&&r.year!==state.year))))throw Error('Hay cobros de fiados vinculados a otros años. Conservá sus registros y respaldos para no cortar el historial de la cuenta.');
 if(['resetYear','resetAll','restore'].includes(command.action)&&((state.accounts||[]).some(a=>a.status==='open')||(state.drawers||[]).some(d=>!d.closedAt)||(state.purchases||[]).some(p=>!p.paidAt)))throw Error('Antes de vaciar o restaurar la gestión, resolvé los fiados, compras pendientes y cajas abiertas.');
}
/** Los cambios de dinero y existencias se escriben juntos mediante el diario de stock. */
export function applyManagement(state,command,catalog,now,contact,context={}){
 let next=structuredClone(state);next.purchases||=[];next.accounts||=[];next.drawers||=[];
 const pools=structuredClone(catalog.stockPools||{}),costs=structuredClone(catalog.purchaseCosts||{}),products=structuredClone(catalog.products);let changed=false,costChanged=false,productsChanged=false;
 const put=(input,options={})=>{next=applyFinanceCommand(next,{action:'saveEntry',entry:input},now,catalog.products,null,options);attachDrawer(next,state,input.id);return next.entries.find(e=>e.id===input.id);};
 const expenseFor=p=>{
  const entry=put({id:'purchase-'+p.id,date:date(command.date||p.date,state.year),kind:'expense',title:p.supplierName,category:'Mercadería',amountCents:p.totalCents,payments:[],paymentMethod:payment(command.paymentMethod,next.settings),notes:p.notes});
  Object.assign(entry,{sourceType:'purchase',linkId:p.id});const changes={expenseId:entry.id,paidAt:now,paymentMethod:entry.paymentMethod};Object.assign(p,changes);const saved=next.purchases.find(row=>row.id===p.id);if(saved)Object.assign(saved,changes);
 };
 switch(command.action){
  case 'purchase':{
   const input=command.purchase,pid=id(input?.id);if(next.purchases.some(p=>p.id===pid))throw Error('Esta compra ya fue registrada.');
   if(!input.supplierId||!contact)throw Error('Seleccioná un proveedor guardado.');
   const receivedOn=date(input.date,state.year);if(!Array.isArray(input.lines)||!input.lines.length||input.lines.length>80)throw Error('Agregá de 1 a 80 artículos a la compra.');
   const seen=new Set(),lines=input.lines.map((line,index)=>{
    let product=products.find(p=>p.id===line.productId);
    if(product&&line.stockSetup){
     const desired=purchaseStockProduct(product,line.stockSetup);
     if(product.stockMode&&product.stockMode!=='off'){
      if(!samePurchaseStock(product,desired))throw Error('El control de stock cambió en otro dispositivo. Actualizá la compra para conservar sus existencias.');
     }else{
      const definitions=desired.stockMode==='separate'?desired.variants.map(v=>({key:stockKey(desired.id,v.id),unit:v.basis==='weight'?'g':'unit'})):[{key:stockKey(desired.id),unit:desired.stockUnit}];
      for(const definition of definitions){const previous=pools[definition.key];if(previous&&(previous.unit!==definition.unit||previous.lotTracking))throw Error('Este producto conserva un stock anterior con otra configuración. Revisalo desde Productos antes de recibir la compra.');pools[definition.key]=previous||{quantity:0,unit:definition.unit};}
      products[products.indexOf(product)]=desired;product=desired;productsChanged=true;changed=true;
     }
    }
    const s=stockInfo(product,line.variantId||'');
    if(!product||!product.active&&!product.needsPrice||!s)throw Error('Para recibir mercadería activá el control de stock del producto.');
    if(seen.has(s.key))throw Error('Agregá cada stock una sola vez; las presentaciones con stock compartido se reciben juntas.');seen.add(s.key);
    const pool=pools[s.key];if(!pool||pool.unit!==s.unit)throw Error('Cambió la unidad del stock. Revisá la compra.');
    const quantity=line.quantity;if(!Number.isSafeInteger(quantity)||quantity<1||quantity>1000000000||pool.quantity+quantity>1000000000)throw Error('Ingresá gramos o unidades individuales enteros mayores a cero.');
    const totalCents=cents(line.totalCents),unitCostCents=Math.round(totalCents*(s.unit==='g'?100:1)/quantity);
    if(pool.lotTracking){const expiresOn=clean(line.expiresOn,10);if(expiresOn&&(!/^\d{4}-\d{2}-\d{2}$/.test(expiresOn)||new Date(expiresOn+'T12:00:00Z').toISOString().slice(0,10)!==expiresOn||expiresOn<receivedOn))throw Error('Revisá el vencimiento del lote recibido.');pool.lots||=[];pool.lots.push({id:'purchase-'+pid+'-'+index,code:clean(line.lotCode,60)||'Compra '+receivedOn,quantity,expiresOn,receivedOn,variantId:s.variantId,customFields:[]});}
    pool.quantity+=quantity;costs[s.key]={unit:s.unit,quantity,totalCents,unitCostCents,date:receivedOn,purchaseId:pid,supplierId:input.supplierId};changed=true;costChanged=true;
    return{productId:product.id,variantId:s.variantId,key:s.key,name:product.name+(s.variantId?' · '+product.variants.find(v=>v.id===s.variantId).name:''),quantity,unit:s.unit,totalCents,unitCostCents,...(line.stockSetup?{stockEnabled:true}:{})};
   });
   const purchase={id:pid,date:receivedOn,supplierId:input.supplierId,supplierName:contact.name,notes:clean(input.notes,500),lines,totalCents:cents(lines.reduce((s,l)=>s+l.totalCents,0)),createdAt:now};
   if(command.paid===true)expenseFor(purchase);next.purchases.push(purchase);break;
  }
  case 'payPurchase':{const p=next.purchases.find(p=>p.id===command.id);if(!p)throw Error('Compra no encontrada.');if(p.paidAt)throw Error('La compra ya está pagada.');expenseFor(p);break;}
  case 'createAccount':{
   const input=command.entry;if(!contact)throw Error('Ingresá el nombre del cliente.');
   if(next.accounts.some(a=>a.id===input?.id)||next.entries.some(e=>e.id===input?.id))throw Error('Este fiado ya fue registrado.');
   if(input.saleScope==='daily'||!Array.isArray(input.items)||!input.items.length)throw Error('Agregá los productos que quedan fiados.');
   const detail=normalizeEntry({...input,customer:contact.name,customerId:contact.id,customerPhone:contact.phone,customerAddress:contact.address,payments:[]},next.settings,next.year,null,false,catalog.products,null,{credit:true});
   if(!detail.amountCents)throw Error('No hay saldo para dejar fiado.');
   next.accounts.push({id:detail.id,detail,customerId:contact.id,customer:contact.name,phone:contact.phone,date:detail.date,totalCents:detail.amountCents,receipts:[],status:'open',flow:'deferred',createdAt:now});break;
  }
  case 'collectAccount':{
   let account=next.accounts.find(a=>a.id===command.id);if(!account||account.status!=='open')throw Error('Este fiado no tiene saldo pendiente.');
   if(!account.detail)throw Error('No se encuentra el detalle del fiado. Actualizá la gestión antes de cobrar.');
   if(next.entries.some(e=>e.id===command.receiptId)||next.accounts.some(a=>a.receipts.some(r=>r.entryId===command.receiptId)))throw Error('Este cobro ya fue registrado.');
   if(account.receipts.length>=1500)throw Error('Se alcanzó el límite de abonos para este fiado.');
   const amount=cents(command.amountCents),collected=account.receipts.reduce((s,r)=>s+r.amountCents,0);if(collected+amount>account.totalCents)throw Error('El cobro supera el saldo del fiado.');
   const input={id:id(command.receiptId),date:date(command.date,state.year),kind:'income',title:'Abono de fiado · '+account.customer,category:'Cobros de fiados',amountCents:amount,payments:command.payments,notes:clean(command.notes,500),customer:account.customer,customerId:account.customerId,customerPhone:account.phone,customerAddress:account.detail.customerAddress};
   const snapshot=normalizeEntry(input,next.settings,next.year,null,false,catalog.products,null,{collection:true}),paid=collected+amount===account.totalCents;
   let row;
   if(paid&&!context.legacyBilled){
    const settlement=settlementFor(account,Number(command.sourceYear||state.year),snapshot.payments);
    const payments=mergeAccountPayments([...account.receipts.flatMap(r=>r.payments||[]),...snapshot.payments]);
    row=put({...account.detail,...input,credit:false,kind:'sale',title:'Venta · fiado de '+account.customer,category:'Ventas',notes:[account.detail.notes,input.notes].filter(Boolean).join(' · ').slice(0,500),payments,sourceType:'account-sale',linkId:account.id,linkYear:Number(command.sourceYear||state.year),settlement},{imported:true});
   }else{row=put(input,{collection:true});Object.assign(row,{sourceType:'account',linkId:account.id,linkYear:Number(command.sourceYear||state.year)});}
   account=next.accounts.find(a=>a.id===command.id);account.receipts.push({entryId:row.id,year:state.year,amountCents:amount,date:row.date,createdAt:now,payments:snapshot.payments,kind:row.kind});
   if(paid){account.status='paid';account.paidAt=now;if(row.kind==='sale'){account.saleId=row.id;account.saleYear=state.year;}else account.legacyBilled=true;}
   break;
  }
  case 'migrateAccount':{
   let account=next.accounts.find(a=>a.id===command.id);if(!account||account.status!=='paid'||!account.detail)throw Error('El fiado anterior todavía no está saldado.');
   if(account.flow==='deferred'||account.legacyBilled)break;
   if(context.legacyBilled){account.legacyBilled=true;break;}
   if(!account.receipts.length||account.receipts.reduce((s,r)=>s+r.amountCents,0)!==account.totalCents)throw Error('El historial anterior no acredita el pago completo del fiado.');
   const lastDate=account.receipts.reduce((last,r)=>r.date>last?r.date:last,account.date);if(command.date!==lastDate)throw Error('Actualizá el fiado para usar la fecha real de su último cobro.');
   const settlement={...settlementFor(account,Number(command.sourceYear||state.year),[]),migration:true};
   const row=put({...account.detail,id:id(command.migrationId),date:date(lastDate,state.year),credit:false,kind:'sale',title:'Venta · fiado saldado de '+account.customer,category:'Ventas',sourceType:'account-sale',linkId:account.id,linkYear:Number(command.sourceYear||state.year),payments:mergeAccountPayments(account.receipts.flatMap(r=>r.payments)),settlement},{imported:true});
   account=next.accounts.find(a=>a.id===command.id);account.saleId=row.id;account.saleYear=state.year;account.flow='deferred';account.migratedAt=now;
   const drawer=next.drawers.find(d=>d.id===row.drawerId);if(drawer)delete row.drawerId;
   break;
  }
  case 'voidAccount':{
   const account=next.accounts.find(a=>a.id===command.id);if(!account||account.status!=='open')throw Error('Fiado no encontrado o cerrado.');if(account.receipts.length)throw Error('Este fiado ya tiene cobros. Conservá su historial y registrá el ajuste correspondiente.');
   if(command.confirmation!=='ANULAR')throw Error('Confirmá la anulación del fiado.');account.status='void';account.voidedAt=now;break;
  }
  case 'openDrawer':{
   if(!next.settings.cashEnabled)throw Error('Activá la caja opcional desde Comisiones y preferencias.');if(next.drawers.some(d=>!d.closedAt))throw Error('Ya hay una caja abierta.');if(next.drawers.some(d=>d.id===command.id))throw Error('Esta caja ya fue registrada.');
   const openingCents=cents(command.openingCents,true);next.drawers.push({id:id(command.id),date:date(command.date,state.year),name:clean(command.name,80)||'Caja del local',openingCents,openedAt:now});break;
  }
  case 'closeDrawer':{
   const drawer=next.drawers.find(d=>d.id===command.id&&!d.closedAt);if(!drawer)throw Error('Esta caja ya está cerrada o no existe.');
   const balance=drawerBalance(next,drawer);if(command.expectedCents!==balance.expectedCents)throw Error('Hubo movimientos durante el recuento. Revisá el efectivo esperado antes de cerrar.');
   if(balance.unknownCount)throw Error('Hay movimientos sin medio de pago. Completalos antes de cerrar la caja.');
   drawer.countedCents=cents(command.countedCents,true);Object.assign(drawer,balance,{differenceCents:drawer.countedCents-balance.expectedCents,closedAt:now,notes:clean(command.notes,500)});break;
  }
  default:throw Error('Operación de gestión inválida.');
 }
 if(next.accounts.length>10000||next.purchases.length>10000||next.drawers.length>1500)throw Error('Se alcanzó el límite de registros de gestión del año.');
 next.updatedAt=now;next.version=crypto.randomUUID();
 return{next,pools,changed,catalogPatch:costChanged||productsChanged?{...(costChanged?{purchaseCosts:costs}:{}),...(productsChanged?{products:mirrorStocks(products,pools),version:crypto.randomUUID(),updatedAt:now}:{})}:undefined};
}
