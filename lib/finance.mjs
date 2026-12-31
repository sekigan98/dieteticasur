import {validateSettlement,currentEntryPayments} from './account-settlement.mjs';
import {restoreManagement} from './management-backup.mjs';
import {saleDiscountForSubtotal} from './coupons.mjs';
import {legacyPaymentLabels,paymentMethods,paymentLabel,validatePaymentMethods,feeForPayment} from './payments.mjs';
import { normalizeSaleItems,saleItemsTotal } from './sales.mjs';
export const paymentLabels=legacyPaymentLabels;
export const expenseCategories = ['Mercadería','Sueldos','Alquiler','Servicios','Transporte','Feria','Mantenimiento','Retiros personales','Otros gastos'];
export const defaultFinanceSettings = {openingCents:0,qrBps:null,debitBps:null,creditFirstBps:null,creditSecondBps:null};
export function emptyFinance(year){return {year:Number(year),version:'initial',updatedAt:null,settings:{...defaultFinanceSettings},entries:[],purchases:[],accounts:[],drawers:[],monthlySales:{},monthSources:{},budgets:[]};}
export function arToday(){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Buenos_Aires',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const p=Object.fromEntries(parts.map(v=>[v.type,v.value]));return `${p.year}-${p.month}-${p.day}`;}
export function amountCents(value){const raw=String(value).replace(/[$\s]/g,'').trim();if(!raw)return 0;const clean=raw.includes(',')?raw.replace(/\./g,'').replace(',','.'): /^\d{1,3}(\.\d{3})+$/.test(raw)?raw.replace(/\./g,''):raw;if(!/^\d+(\.\d{1,2})?$/.test(clean))throw new Error('Importe inválido. Usá, por ejemplo, 15.000,50.');const n=Math.round(Number(clean)*100);if(!Number.isSafeInteger(n)||n<0||n>10000000000)throw new Error('El importe debe estar entre cero y $100.000.000.');return n;}
export function signedCents(value){const str=String(value).trim();return str.startsWith('-')?-amountCents(str.slice(1)):amountCents(str);}
export function centsInput(cents){return String((cents||0)/100).replace('.',',');}
export function percentageBps(value){if(value===''||value===null)return null;const n=Number(String(value).replace(',','.'));if(!Number.isFinite(n)||n<0||n>100||Math.abs(n*100-Math.round(n*100))>1e-6)throw new Error('Cada comisión debe ser un porcentaje entre 0 y 100 con hasta dos decimales.');return Math.round(n*100);}
const text=(value,max=120)=>String(value||'').trim().slice(0,max);
function cents(n,allowZero=true){if(!Number.isSafeInteger(n)||n<(allowZero?0:1)||n>10000000000)throw new Error('Importe fuera de rango.');return n;}
function monthOK(month,year){return new RegExp(`^${year}-(0[1-9]|1[0-2])$`).test(month);}
export function validateFinanceSettings(input){const result={openingCents:input.openingCents};if(!Number.isSafeInteger(result.openingCents)||Math.abs(result.openingCents)>10000000000)throw new Error('Saldo inicial inválido.');for(const k of ['qrBps','debitBps','creditFirstBps','creditSecondBps']){const n=input[k]??null;if(n!==null&&(!Number.isInteger(n)||n<0||n>10000))throw new Error('Revisá los porcentajes de comisión.');result[k]=n;}if(input.paymentMethods!==undefined)result.paymentMethods=validatePaymentMethods(input.paymentMethods);result.cashEnabled=input.cashEnabled===true;const preferred=String(input.defaultPaymentMethod||'');result.defaultPaymentMethod=paymentMethods(result).some(method=>method.active&&method.id===preferred)?preferred:'';return result;}
export function feeFor(gross,method,settings){cents(gross);return feeForPayment(gross,method,settings);}
/** @param {any} input @param {any} settings @param {number} year @param {any} [previous] @param {boolean} [imported] */
export function normalizeEntry(input,settings,year,previous=null,imported=false,products=[],trustedItems=null,options={}){
  const id=text(input.id,80);if(!/^[a-zA-Z0-9_-]{1,80}$/.test(id))throw new Error('Identificador de movimiento inválido.');
  const date=String(input.date||'');const parsed=new Date(date+'T12:00:00Z');if(!new RegExp(`^${year}-\\d{2}-\\d{2}$`).test(date)||Number.isNaN(parsed.getTime())||parsed.toISOString().slice(0,10)!==date)throw new Error('La fecha debe ser válida y pertenecer al año seleccionado.');
  if(!['sale','expense','income'].includes(input.kind))throw new Error('Tipo de movimiento inválido.');
  const title=text(input.title),category=text(input.category,60);if(!title||!category)throw new Error('Completá descripción y categoría.');
  const entry={id,date,precision:input.precision==='month'?'month':'day',kind:input.kind,title,category,notes:text(input.notes,500),amountCents:0,payments:[],saleScope:input.saleScope==='daily'?'daily':'single',sourceKey:text(input.sourceKey,180),source:text(input.source,240)};
  if(input.customer!==undefined)entry.customer=text(input.customer,120);
  for(const field of ['customerId','customerPhone','customerAddress','paymentMethod'])if(input[field]!==undefined)entry[field]=text(input[field],field==='customerAddress'?240:100);
  for(const field of ['sourceType','linkId','drawerId'])if(previous?.[field]||imported&&input[field])entry[field]=text(previous?.[field]||input[field],100);
  if(previous?.linkYear||imported&&input.linkYear)entry.linkYear=Number(previous?.linkYear||input.linkYear);
  if(entry.kind==='sale'){
    if(!Array.isArray(input.payments)||input.payments.length>24)throw new Error('Revisá los medios de pago.');const used=new Set();
    const credit=options.credit===true||previous?.credit===true||imported&&input.credit===true;
    if(credit){if(input.payments.length)throw Error('Un fiado se cobra desde la cuenta del cliente.');entry.credit=true;}
    entry.payments=input.payments.filter(p=>p.grossCents!==0).map(p=>{if(!p||typeof p.method!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(p.method)||used.has(p.method))throw new Error('Medio de pago inválido o repetido.');used.add(p.method);const grossCents=cents(p.grossCents,false);let f;
      const old=previous?.payments.find(o=>o.method===p.method&&o.grossCents===grossCents);
      if(imported&&Number.isSafeInteger(p.feeCents)){if(p.feeCents<0||p.feeCents>grossCents)throw new Error('Comisión importada inválida.');const rates=Array.isArray(p.rates)?p.rates:[];if(rates.length>5||rates.some(n=>!Number.isInteger(n)||n<0||n>10000))throw new Error('Tasas históricas inválidas.');const definition=paymentMethods(settings).find(m=>m.id===p.method);f={feeCents:p.feeCents,rates,methodName:text(p.methodName,80)||legacyPaymentLabels[p.method]||definition?.name||`Medio histórico (${p.method})`,...(Array.isArray(p.charges)?{charges:validatePaymentMethods([{id:p.method,name:text(p.methodName,80)||p.method,active:false,calculation:p.calculation||'sequential',charges:p.charges}])[0].charges,calculation:p.calculation||'sequential'}:{})};}
      else if(old)f={feeCents:old.feeCents,rates:old.rates,methodName:old.methodName||legacyPaymentLabels[p.method]||paymentLabel(old,settings),...(old.charges?{charges:old.charges,calculation:old.calculation}: {})};else f=feeFor(grossCents,p.method,settings);
      return {method:p.method,grossCents,...f};});
    entry.amountCents=entry.payments.reduce((n,p)=>n+p.grossCents,0);cents(entry.amountCents);
    entry.customer=text(input.customer,120);
    if(input.billingChoice!==undefined&&!['now','later'].includes(input.billingChoice))throw new Error('Elegí emitir la factura ahora o dejarla pendiente.');
    entry.billingChoice=input.billingChoice||previous?.billingChoice||'later';
    entry.items=normalizeSaleItems(input.items,products,previous?.items||trustedItems||[],imported);
    const savedDiscount=previous?.discount;
    const discountRule=savedDiscount&&(savedDiscount.source!=='manual'||input.discount===undefined)?savedDiscount:input.discount;
    let subtotal=entry.items.length?saleItemsTotal(entry.items):entry.credit?cents(input.amountCents,false):entry.amountCents;
    if(discountRule){
      if(entry.saleScope==='daily')throw Error('Aplicá el descuento en una venta individual.');
      if(!entry.items.length){
        if(discountRule.source!=='manual')throw Error('Una venta con cupón debe conservar el detalle de productos.');
        subtotal=cents(discountRule.subtotalCents,false);
      }
      entry.discount=saleDiscountForSubtotal(discountRule,subtotal);
      if(imported&&(entry.discount.amountCents!==discountRule.amountCents||subtotal!==discountRule.subtotalCents))throw Error('El descuento del respaldo no coincide con el subtotal.');
    }
    if(entry.credit)entry.amountCents=subtotal-(entry.discount?.amountCents||0);
    if(entry.amountCents===0&&(!entry.discount||entry.discount.amountCents!==subtotal))throw Error('El importe de la venta debe ser mayor que cero.');
    if(entry.items.length&&entry.saleScope==='daily')throw new Error('Para detallar productos elegí una venta individual, no un total diario.');
    if(subtotal-(entry.discount?.amountCents||0)!==entry.amountCents)throw new Error('Los cobros deben coincidir con el total a cobrar. Revisá las cantidades, los precios y los importes.');
  }else{
    entry.amountCents=cents(input.amountCents,false);
    if(entry.paymentMethod&&entry.paymentMethod!==previous?.paymentMethod&&!imported&&!paymentMethods(settings).some(m=>m.id===entry.paymentMethod&&m.active))throw Error('Elegí un medio de pago activo.');
    if(options.collection||previous?.sourceType==='account'||imported&&input.sourceType==='account'){
      const paymentSale=normalizeEntry({...input,kind:'sale',items:[],discount:null},settings,year,previous?{...previous,kind:'sale'}:null,imported,products);
      if(paymentSale.amountCents!==entry.amountCents)throw Error('El cobro debe coincidir con la suma de sus medios de pago.');
      entry.payments=paymentSale.payments;
    }
  }
  const settlement=previous?.settlement||imported&&input.settlement;if(settlement)entry.settlement=validateSettlement(settlement,entry);
  if(previous?.stockAdjustments)entry.stockAdjustments=structuredClone(previous.stockAdjustments);
  else if(imported&&input.stockAdjustments!==undefined){
    if(!Array.isArray(input.stockAdjustments)||input.stockAdjustments.length>1000)throw Error('El respaldo tiene un historial de ajustes de stock inválido.');
    entry.stockAdjustments=input.stockAdjustments.map(adjustment=>{
      if(!adjustment||!Number.isSafeInteger(adjustment.quantity)||adjustment.quantity<1||adjustment.quantity>1000000000||!['g','unit'].includes(adjustment.unit)||adjustment.reason!=='internal-sale'||!Number.isFinite(Date.parse(adjustment.recordedAt))||!/^[a-zA-Z0-9_-]{1,80}$/.test(adjustment.productId)||adjustment.variantId&&!/^[a-zA-Z0-9_-]{1,80}$/.test(adjustment.variantId)||adjustment.key!==JSON.stringify([adjustment.productId,adjustment.variantId||'']))throw Error('El respaldo tiene un ajuste de stock inválido.');
      return{key:adjustment.key,productId:adjustment.productId,variantId:adjustment.variantId||'',name:text(adjustment.name,240),unit:adjustment.unit,quantity:adjustment.quantity,recordedAt:text(adjustment.recordedAt,40),reason:'internal-sale',...(adjustment.lotId?{lotId:text(adjustment.lotId,80)}:{})};
    });
  }
  return entry;
}
export function entryTotals(entry){if(entry.credit)return{grossCents:0,feeCents:0,netCents:0};const payments=currentEntryPayments(entry),gross=entry.settlement?payments.reduce((s,p)=>s+p.grossCents,0):entry.amountCents;if(!payments.length)return{grossCents:gross,feeCents:0,netCents:gross};const fee=payments.reduce((s,p)=>s+p.feeCents,0);return{grossCents:gross,feeCents:fee,netCents:gross-fee};}
export function monthReport(state,month){
  const prefix=`${state.year}-${String(month).padStart(2,'0')}`;const entries=state.entries.filter(e=>!e.voided&&e.date.startsWith(prefix));const sales=entries.filter(e=>e.kind==='sale');const reference=state.monthlySales[prefix];const source=state.monthSources[prefix]||'daily';
  const daily=sales.reduce((a,e)=>{const t=entryTotals(e);return {grossCents:a.grossCents+t.grossCents,feeCents:a.feeCents+t.feeCents,netCents:a.netCents+t.netCents};},{grossCents:0,feeCents:0,netCents:0});
  let salesGross=daily.grossCents,fees=daily.feeCents,salesNet=daily.netCents;
  if(source==='summary'&&reference){salesGross=reference.basis==='gross'?reference.amountCents:null;fees=null;salesNet=reference.basis==='net'?reference.amountCents:null;}
  const extraEntries=entries.filter(e=>e.kind==='income'),extras=extraEntries.reduce((s,e)=>s+entryTotals(e).netCents,0),expenses=entries.filter(e=>e.kind==='expense').reduce((s,e)=>s+e.amountCents,0);
  if(fees!==null)fees+=extraEntries.reduce((sum,e)=>sum+entryTotals(e).feeCents,0);
  const net=salesNet===null?null:salesNet+extras;const budget=state.budgets.filter(b=>b.month===prefix).reduce((s,b)=>s+b.targetCents,0);
  return {month:prefix,source,grossCents:salesGross,feeCents:fees,salesNetCents:salesNet,extraIncomeCents:extras,netCents:net,expenseCents:expenses,balanceCents:net===null?null:net-expenses,budgetCents:budget,daily,reference:reference||null,referenceDifferenceCents:reference?((reference.basis==='net'?daily.netCents:daily.grossCents)-reference.amountCents):null,entryCount:entries.length};
}
export function financeReport(state,month='all'){const months=month==='all'?Array.from({length:12},(_,i)=>monthReport(state,i+1)):[monthReport(state,Number(month))];const sum=key=>months.some(m=>m[key]===null)?null:months.reduce((n,m)=>n+m[key],0);return {months,grossCents:sum('grossCents'),feeCents:sum('feeCents'),netCents:sum('netCents'),expenseCents:sum('expenseCents'),balanceCents:sum('balanceCents'),budgetCents:sum('budgetCents'),openingCents:state.settings.openingCents};}
export function dayReport(state,date){
  const parsed=new Date(date+'T12:00:00Z');
  if(!new RegExp(`^${state.year}-\\d{2}-\\d{2}$`).test(date)||Number.isNaN(parsed.getTime())||parsed.toISOString().slice(0,10)!==date)throw new Error('Elegí una fecha válida dentro del año seleccionado.');
  const month=date.slice(0,7),active=state.entries.filter(e=>!e.voided),entries=active.filter(e=>e.date===date&&e.precision!=='month');
  const sales=entries.filter(e=>e.kind==='sale').reduce((a,e)=>{const t=entryTotals(e);return{grossCents:a.grossCents+t.grossCents,feeCents:a.feeCents+t.feeCents,netCents:a.netCents+t.netCents};},{grossCents:0,feeCents:0,netCents:0});
  const extraEntries=entries.filter(e=>e.kind==='income'),extra=extraEntries.reduce((n,e)=>n+entryTotals(e).netCents,0),expense=entries.filter(e=>e.kind==='expense').reduce((n,e)=>n+e.amountCents,0);
  const unallocated=active.filter(e=>e.precision==='month'&&e.date.startsWith(month));
  return{date,months:[],grossCents:sales.grossCents,feeCents:sales.feeCents+extraEntries.reduce((sum,e)=>sum+entryTotals(e).feeCents,0),netCents:sales.netCents+extra,expenseCents:expense,balanceCents:sales.netCents+extra-expense,budgetCents:0,openingCents:state.settings.openingCents,entryCount:entries.length,
    undatedExpenseCents:unallocated.filter(e=>e.kind==='expense').reduce((n,e)=>n+e.amountCents,0),undatedIncomeCents:unallocated.filter(e=>e.kind!=='expense').reduce((n,e)=>n+entryTotals(e).netCents,0),usesMonthlySummary:state.monthSources[month]==='summary'&&!!state.monthlySales[month]};
}
export function validateImport(payload,settings,year){
  if(!payload||!Array.isArray(payload.entries)||payload.entries.length>1500)throw new Error('La importación admite hasta 1500 movimientos por archivo.');
  const rows=payload.entries.map(e=>normalizeEntry(e,settings,year,null,true));const keys=new Set();for(const e of rows){if(!e.sourceKey||keys.has(e.sourceKey))throw new Error('Hay filas sin referencia de origen o repetidas.');keys.add(e.sourceKey);}
  const summaries={};for(const [month,s]of Object.entries(payload.monthlySales||{})){if(!monthOK(month,year)||!s||!['net','gross'].includes(s.basis))throw new Error('Resumen mensual inválido.');summaries[month]={amountCents:cents(s.amountCents),basis:s.basis,source:text(s.source,240)};}
  return {entries:rows,monthlySales:summaries};
}
export function applyFinanceCommand(state,command,now=new Date().toISOString(),products=[],trustedItems=null,options={}){
  const next=structuredClone(state),action=command.action;
  function stamp(entry,old){return {...entry,createdAt:old?.createdAt||now,updatedAt:now,voided:old?.voided||false,history:old?[...(old.history||[]),{at:now,previous:{...old,history:undefined}}].slice(-10):[]};}
  if(action==='saveEntry'){
    const old=next.entries.find(e=>e.id===command.entry?.id);const entry=normalizeEntry(command.entry,next.settings,next.year,old,options.imported===true,products,trustedItems,options);
    if(old?.voided)throw new Error('Restaurá el movimiento antes de editarlo.');
    const month=entry.date.slice(0,7);if(entry.kind==='sale'&&next.monthSources[month]==='summary')throw new Error('Este mes utiliza el resumen histórico. Elegí registro diario antes de cargar ventas nuevas para ese mes.');
    if(entry.kind==='sale'&&next.entries.some(e=>e.id!==entry.id&&!e.voided&&!e.credit&&e.kind==='sale'&&e.date===entry.date&&(e.saleScope==='daily'||entry.saleScope==='daily')))throw new Error('Ese día ya tiene ventas registradas. Un total diario no se puede mezclar con ventas individuales del mismo día.');
    const index=next.entries.findIndex(e=>e.id===entry.id);const result=stamp(entry,old);if(index<0)next.entries.push(result);else next.entries[index]=result;
  }else if(action==='voidEntry'||action==='restoreEntry'){
    const i=next.entries.findIndex(e=>e.id===command.id);if(i<0)throw new Error('Movimiento no encontrado.');const old=next.entries[i];next.entries[i]=stamp({...old,voided:action==='voidEntry'},old);next.entries[i].voided=action==='voidEntry';
  }else if(action==='settings')next.settings=validateFinanceSettings({...command.settings,...(command.settings.paymentMethods===undefined&&next.settings.paymentMethods!==undefined?{paymentMethods:next.settings.paymentMethods}: {})});
  else if(action==='monthSource'){
    if(!monthOK(command.month,next.year)||!['daily','summary'].includes(command.source)||command.source==='summary'&&!next.monthlySales[command.month])throw new Error('Fuente del mes inválida.');next.monthSources[command.month]=command.source;
  }else if(action==='summary'){
    const row=command.summary;if(!row||!monthOK(row.month,next.year)||!['net','gross'].includes(row.basis))throw new Error('Resumen mensual inválido.');const previous=next.monthlySales[row.month];next.monthlySales[row.month]={amountCents:cents(row.amountCents),basis:row.basis,source:previous?.source||'Resumen cargado en el panel',updatedAt:now,history:previous?[...(previous.history||[]),{at:now,amountCents:previous.amountCents,basis:previous.basis}].slice(-10):[]};if(!next.monthSources[row.month])next.monthSources[row.month]=next.entries.some(e=>!e.voided&&e.kind==='sale'&&e.date.startsWith(row.month))?'daily':'summary';
  }else if(action==='budget'){
    const b=command.budget;if(!b||!monthOK(b.month,next.year)||!text(b.category,60))throw new Error('Presupuesto inválido.');const row={month:b.month,category:text(b.category,60),targetCents:cents(b.targetCents)};next.budgets=next.budgets.filter(x=>!(x.month===row.month&&x.category===row.category));next.budgets.push(row);
  }else if(action==='import'){
    const imported=validateImport(command.payload,next.settings,next.year);
    // Reimportar omite filas existentes, incluso anuladas; no resucita ni duplica movimientos.
    for(const entry of imported.entries)if(!next.entries.some(e=>e.sourceKey===entry.sourceKey)){if(entry.kind==='sale'&&next.entries.some(e=>!e.voided&&!e.credit&&e.kind==='sale'&&e.date===entry.date&&(e.saleScope==='daily'||entry.saleScope==='daily')))throw new Error(`El día ${entry.date} ya tiene ventas registradas. Revisá ese día antes de importar un total diario.`);next.entries.push(stamp({...entry,id:crypto.randomUUID()},null));}
    for(const [month,summary]of Object.entries(imported.monthlySales)){if(!next.monthlySales[month])next.monthlySales[month]=summary;if(!next.monthSources[month])next.monthSources[month]=next.entries.some(e=>!e.voided&&e.kind==='sale'&&e.date.startsWith(month))?'daily':'summary';}
    if(command.preferDaily===true){for(const entry of imported.entries)if(entry.kind==='sale')next.monthSources[entry.date.slice(0,7)]='daily';}
    if(command.applyRates===true&&command.payload.settings)next.settings=validateFinanceSettings({...command.payload.settings,openingCents:next.settings.openingCents,...(next.settings.paymentMethods!==undefined?{paymentMethods:next.settings.paymentMethods}: {})});
  }else if(action==='resetYear'){
    if(command.confirmation!==`BORRAR ${next.year}`)throw new Error(`Escribí BORRAR ${next.year} para confirmar el vaciado.`);
    const reset=emptyFinance(next.year);reset.settings={...next.settings,openingCents:0};Object.assign(next,reset);
  }else if(action==='restore'){
    const data=command.data;if(!data||data.year!==next.year||!Array.isArray(data.entries)||data.entries.length>10000)throw new Error('El respaldo no corresponde al año seleccionado.');
    next.settings=validateFinanceSettings(data.settings);next.entries=data.entries.map(e=>({...normalizeEntry(e,next.settings,next.year,null,true),createdAt:text(e.createdAt,40)||now,updatedAt:now,voided:e.voided===true,history:[]}));
    if(new Set(next.entries.map(e=>e.id)).size!==next.entries.length)throw new Error('El respaldo tiene movimientos duplicados.');
    Object.assign(next,restoreManagement(data,next,normalizeEntry));
    next.monthlySales=validateImport({entries:[],monthlySales:data.monthlySales},next.settings,next.year).monthlySales;next.monthSources={};for(const [month,source]of Object.entries(data.monthSources||{})){if(!monthOK(month,next.year)||!['daily','summary'].includes(source)||source==='summary'&&!next.monthlySales[month])throw new Error('Fuente de resumen inválida.');next.monthSources[month]=source;}
    next.budgets=[];for(const b of data.budgets||[]){if(!monthOK(b.month,next.year)||!text(b.category,60))throw new Error('Presupuesto inválido en respaldo.');next.budgets.push({month:b.month,category:text(b.category,60),targetCents:cents(b.targetCents)});}
  }else throw new Error('Operación inválida.');
  if(next.entries.length>10000)throw new Error('Se alcanzó el máximo de 10.000 movimientos por año.');next.version=crypto.randomUUID();next.updatedAt=now;return next;
}
export function csvFinance(state){const q=s=>{const t=String(s??'');return '"'+(/^[=+\-@\t\r]/.test(t)?"'"+t:t).replace(/"/g,'""')+'"';};const head=['Fecha','Precisión','Tipo','Descripción','Categoría','Bruto','Comisiones','Neto','Estado','Origen','Cliente','Productos vendidos'];const rows=state.entries.map(e=>{const t=entryTotals(e);return [e.date,e.precision,e.kind,e.title,e.category,t.grossCents/100,t.feeCents/100,t.netCents/100,e.voided?'Anulado':e.kind==='sale'&&state.monthSources[e.date.slice(0,7)]==='summary'?'Solo referencia (se usa resumen mensual)':'Activo',e.source||'Manual',e.customer||'',(e.items||[]).map(i=>i.manual?`${i.name}: Importe manual (${i.totalCents/100})`:`${i.name}: ${i.quantity} ${i.basis==='weight'?'g':'unidades'} (${i.totalCents/100})`).join(' | ')];});for(const [month,s]of Object.entries(state.monthlySales))rows.push([month,'month','Resumen histórico',month,'Ventas',s.basis==='gross'?s.amountCents/100:'','',s.basis==='net'?s.amountCents/100:'',state.monthSources[month]==='summary'?'Usado en total':'Solo referencia',s.source,'','']);return '\uFEFF'+[head,...rows].map(r=>r.map(q).join(';')).join('\r\n');}
