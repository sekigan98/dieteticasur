'use client';
import { useEffect, useImperativeHandle, useRef, useState } from 'react';
import {createPortal} from 'react-dom';
import { ApiError,api,downloadFile } from '../lib/api';
import {useDialog} from './useDialog';
import {currentEntryPayments} from '../lib/account-settlement.mjs';
import {queueAutomaticTicket} from '../lib/auto-print';
import useOfflineSales from './useOfflineSales';
import OfflineSalesStatus from './OfflineSalesStatus';
import CustomerPicker from './CustomerPicker';
import CashChangeCalculator from './CashChangeCalculator';
import EditorFrame from './EditorFrame';
import {scanSaleItems} from '../lib/sale-scanner.mjs';
import useSaleDrafts,{type DiscountInput,type SaleDraft} from './useSaleDrafts';
import {saleDraftLabel} from '../lib/sale-drafts.mjs';
import {saleDiscountForSubtotal,discountLine} from '../lib/coupons.mjs';
import {financeTarget} from '../lib/concurrent-edits.mjs';
import { money } from '../lib/catalog.mjs';
import { arToday,amountCents,centsInput,emptyFinance,expenseCategories,financeReport,dayReport,entryTotals,normalizeEntry,csvFinance,monthReport } from '../lib/finance.mjs';
import { readFinanceFile } from '../lib/finance-import.mjs';
import type {FinanceState,FinanceEntry,FinanceImport,SaleDiscount,SaleItem,Payment} from '../lib/finance-types';
import {Icon} from './Icon';
import PanelNavigation from './PanelNavigation';
import MobileDetails from './MobileDetails';
import ReportTable from './ReportTable';
import SaleItemsEditor from './SaleItemsEditor';
import ProductSalesReport from './ProductSalesReport';
import ReceiptDialog from './ReceiptDialog';
import {usePrinter} from './PrinterSettings';
import {FiscalSaleDialog} from './FiscalPanel';
import {FiscalPdfActions} from './FiscalDocument';
import FiscalStatus from './FiscalStatus';
import type {FiscalMovementStatus,FiscalMovementStatuses} from '../lib/fiscal-types';
import PaymentMethodsEditor from './PaymentMethodsEditor';
import {filterFinanceMovements} from '../lib/finance-view.mjs';
import {dateRange,weekRange,rangeYears,shiftDate} from '../lib/date-period.mjs';
import {financeRangeReport} from '../lib/finance-range.mjs';
import {announceProductAdded} from '../lib/product-feedback.mjs';
import {paymentMethods,paymentLabel} from '../lib/payments.mjs';
import {optionKey} from '../lib/product-options.mjs';
import {saleItemsTotal,soldQuantity} from '../lib/sales.mjs';
import type {Catalog} from '../lib/types';
import seed from '../data/catalog-seed.json';
const monthNames=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
const display=(cents:number|null)=>cents===null?'Sin desglose':money(cents);
const noDiscount:DiscountInput={type:'',value:''};
const totalPayments=(payments:Record<string,string>)=>Object.values(payments).reduce((sum,value)=>sum+amountCents(value),0);
const paymentLines=(payments:Record<string,string>)=>Object.entries(payments)
  .map(([method,value])=>({method,grossCents:amountCents(value)})).filter(row=>row.grossCents>0);

function salePricing({items,discount,manual,subtotalInput,payments}:{
  items:SaleItem[]|null;discount?:SaleDiscount;manual:DiscountInput;subtotalInput:string;payments:Record<string,string>;
}){
  let subtotalCents=0;
  try{
    subtotalCents=items?saleItemsTotal(items):manual.type?amountCents(subtotalInput):totalPayments(payments);
    const rule=discount&&!('source' in discount)?discount:null;
    if(!rule&&manual.type){
      if(!subtotalCents)throw Error('Ingresá el subtotal antes de aplicar un descuento.');
      if(!manual.value.trim())throw Error('Ingresá el descuento.');
      const value=manual.type==='percent'&&!/^\d+(?:[.,]\d{1,2})?$/.test(manual.value.trim())?NaN:amountCents(manual.value);
      const applied=saleDiscountForSubtotal({source:'manual',type:manual.type,value},subtotalCents) as SaleDiscount;
      return{subtotalCents,totalCents:subtotalCents-applied.amountCents,discount:applied,error:''};
    }
    const applied=saleDiscountForSubtotal(rule,subtotalCents) as SaleDiscount|null;
    return{subtotalCents,totalCents:subtotalCents-(applied?.amountCents||0),discount:applied,error:''};
  }catch(error){return{subtotalCents,totalCents:null,discount:null,error:(error as Error).message};}
}
function fresh(kind:FinanceEntry['kind']):FinanceEntry{return{id:crypto.randomUUID(),date:arToday(),precision:'day',kind,saleScope:'single',title:kind==='sale'?'Venta confirmada':'',category:kind==='sale'?'Ventas':kind==='income'?'Otros ingresos':'Mercadería',notes:'',amountCents:0,payments:[]};}
export type SaleScannerHandle={scan:(code:string,products?:Catalog["products"])=>void};
export default function FinancePanel({initialState,catalog=seed as Catalog,onCatalogUpdated,scannerRef,onCreateProduct,suspended=false,active=true,quickSaleTarget}:{initialState?:FinanceState;catalog?:Catalog;onCatalogUpdated?:()=>Promise<void>;scannerRef?:React.Ref<SaleScannerHandle>;onCreateProduct?:(code:string)=>void;suspended?:boolean;active?:boolean;quickSaleTarget?:HTMLDivElement|null}={}){
  const [year,setYear]=useState(Number(arToday().slice(0,4))),[month,setMonth]=useState(arToday().slice(5,7)),[state,setState]=useState<FinanceState>(initialState||(emptyFinance(year) as FinanceState)),[view,setView]=useState('summary'),[loaded,setLoaded]=useState(!!initialState),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[filter,setFilter]=useState(''),[showVoided,setShowVoided]=useState(false);
  const financeBase=useRef(state);
  const printer=usePrinter('dietetica-sur');
  const [billingPrompt,setBillingPrompt]=useState<{entry:FinanceEntry;showReceipt:boolean}|null>(null),[fiscalEntry,setFiscalEntry]=useState<FinanceEntry|null>(null);
  const [fiscalLookup,setFiscalLookup]=useState<{key:string;data?:FiscalMovementStatuses;error?:string}|null>(null);
  const [saleStep,setSaleStep]=useState<'products'|'checkout'>('products'),[receiptAfterSave,setReceiptAfterSave]=useState(false);
  const [remoteEntry,setRemoteEntry]=useState<FinanceEntry|null>(null);
  const [priceUpdate,setPriceUpdate]=useState<SaleItem[]|null>(null);
  const [primaryMethod,setPrimaryMethod]=useState(''),[combine,setCombine]=useState(false),[selectedMethods,setSelectedMethods]=useState<string[]>([]);
  const [cashReceived,setCashReceived]=useState(''),[cashCalculatorOpen,setCashCalculatorOpen]=useState(false);
  const {drafts,draftError,saveDraft,openDraft,removeDraft}=useSaleDrafts();
  const offline=useOfflineSales((next,row)=>{if(next.year===year){financeBase.current=next;setState(next);setLoaded(true);}removeDraft(row.command.entry.id);setNotice('Venta sincronizada. Podés facturarla desde Movimientos.');const saved=next.entries.find(e=>e.id===row.command.entry.id);if(saved)void queueAutomaticTicket(saved,next.generation||'legacy').catch(e=>setError(e.message));void onCatalogUpdated?.();});
  const entryBase=useRef<FinanceEntry|null>(null),editingScope=useRef({generation:'legacy',resetMarker:'legacy'});
  const submittingEntry=useRef(false);
  const operation=useRef<{id:string;payload:string;allowStockShortfall?:boolean}>({id:'',payload:''}),snapshotRef=useRef<SaleDraft|null>(null);

  const [movementWindow,setMovementWindow]=useState({key:'',limit:50});
  const [movementKind,setMovementKind]=useState('all'),[recentItemKeys,setRecentItemKeys]=useState<string[]>([]);
  const [saleMode,setSaleMode]=useState('items'),[receipt,setReceipt]=useState<FinanceEntry|null>(null);
  const [periodMode,setPeriodMode]=useState('period'),[selectedDay,setSelectedDay]=useState(arToday()),[weekAnchor,setWeekAnchor]=useState(arToday()),[rangeFrom,setRangeFrom]=useState(arToday()),[rangeTo,setRangeTo]=useState(arToday());
  const [rangeData,setRangeData]=useState<{key:string;states:FinanceState[];error:string}|null>(null),[rangeReload,setRangeReload]=useState(0);
  const isRange=periodMode==='week'||periodMode==='range';
  const dayDate=selectedDay.startsWith(`${year}-`)?selectedDay:year===Number(arToday().slice(0,4))?arToday():`${year}-01-01`;
  let selectedRange:{from:string;to:string}|null=null,rangeValidation='';
  if(isRange){try{selectedRange=periodMode==='week'?weekRange(weekAnchor):dateRange(rangeFrom,rangeTo);}catch(e){rangeValidation=(e as Error).message;}}
  const otherYears=selectedRange?rangeYears(selectedRange).filter(value=>value!==year):[];
  const rangeDataKey=JSON.stringify({years:otherYears,generation:state.generation||'legacy',refresh:rangeReload});
  useEffect(()=>{
    const scope=JSON.parse(rangeDataKey) as {years:number[];generation:string};if(!scope.years.length)return;let active=true;
    Promise.all(scope.years.map(value=>api(`admin/finance?year=${value}`) as Promise<FinanceState>)).then(states=>{if(!active)return;if(states.some(source=>(source.generation||'legacy')!==scope.generation))throw Error('La gestión cambió durante la consulta. Actualizá los datos para ver el período completo.');setRangeData({key:rangeDataKey,states,error:''});}).catch(e=>{if(active)setRangeData({key:rangeDataKey,states:[],error:e.message});});
    return()=>{active=false;};
  },[rangeDataKey]);
  const rangeReady=!otherYears.length||rangeData?.key===rangeDataKey,rangeError=rangeValidation||(otherYears.length&&rangeReady?rangeData?.error||'':'');
  const reportStates=[state,...(rangeData?.key===rangeDataKey?rangeData.states:[])];
  function selectEntrySource(entry:FinanceEntry){const source=reportStates.find(value=>value.year===Number(entry.date.slice(0,4)))||state;if(source.year!==year){financeBase.current=source;setState(source);setYear(source.year);setLoaded(true);}return source;}
  const [resetOpen,setResetOpen]=useState(false),[resetScope,setResetScope]=useState('year'),[resetConfirmation,setResetConfirmation]=useState('');
  const [editing,setEditing]=useState<FinanceEntry|null>(null),[amount,setAmount]=useState(''),[payments,setPayments]=useState<Record<string,string>>({}),[pending,setPending]=useState<{id:string;restore:boolean}|null>(null);
  const [discountInput,setDiscountInput]=useState<DiscountInput>(noDiscount);
  const [quickSaleError,setQuickSaleError]=useState('');
  const [imported,setImported]=useState<FinanceImport|null>(null),[confirmed,setConfirmed]=useState(false),[basis,setBasis]=useState('net'),[preferDaily,setPreferDaily]=useState(true),[importYear,setImportYear]=useState(year);
  const [summaryEditing,setSummaryEditing]=useState<{month:string;value:string;basis:string}|null>(null);
  const [budgetCategory,setBudgetCategory]=useState('Mercadería'),[budgetMonth,setBudgetMonth]=useState(arToday().slice(5,7)),[budgetAmount,setBudgetAmount]=useState(''),[restoreData,setRestoreData]=useState<FinanceState|null>(null);
  const draftRef=useRef(editing);draftRef.current=editing;
  const [unknownCode,setUnknownCode]=useState<string|null>(null);
  useDialog(unknownCode?'unknown-code':editing&&!suspended?'finance-entry':false);
  function scanCode(code:string,products=catalog.products){
    try{
      if(!loaded)throw Error('Esperá a que se carguen los datos de ventas.');
      if(busy||billingPrompt||fiscalEntry||receipt||resetOpen)throw Error('Terminá la operación abierta antes de escanear otra venta.');
      const old=draftRef.current;
      if(old&&(old.kind!=='sale'||old.createdAt||old.source||old.saleScope==='daily'||saleMode==='amount'))throw Error('Terminá o cerrá el movimiento abierto antes de iniciar una venta con la lectora.');
      const entry=old||fresh('sale');
      if(!old){entryBase.current=null;editingScope.current={generation:state.generation||'legacy',resetMarker:state.resetMarker||'legacy'};operation.current={id:'',payload:''};setPrimaryMethod(state.settings.defaultPaymentMethod||'');setCombine(false);setSelectedMethods(state.settings.defaultPaymentMethod?[state.settings.defaultPaymentMethod]:[]);}
      if(!old&&year!==Number(entry.date.slice(0,4))){setYear(Number(entry.date.slice(0,4)));setLoaded(false);}
      const items=scanSaleItems(products,entry.items||[],code) as SaleItem[]|null;
      if(!old){draftRef.current={...entry,items:[]};setEditing(draftRef.current);setSaleMode('items');setPayments({});setAmount('');setDiscountInput(noDiscount);setRecentItemKeys([]);}
      if(items){
        const next={...entry,items};draftRef.current=next;setEditing(next);setSaleMode('items');
        const added=items.find(item=>{const previous=entry.items?.find(oldItem=>optionKey(oldItem.productId,oldItem.variantId)===optionKey(item.productId,item.variantId));return !previous||item.quantity>previous.quantity;});
        if(added){markAdded(optionKey(added.productId,added.variantId));announceProductAdded(added.name);}
        setNotice('Producto sumado a la venta.');setSaleStep('products');setError('');
      }else{setUnknownCode(code);setError('');}
      setView('entries');
    }catch(e){setError((e as Error).message);}
  }
  useImperativeHandle(scannerRef,()=>({scan:scanCode}));
  async function load(targetYear=year){setBusy(true);setError('');try{const data=await api(`admin/finance?year=${targetYear}`) as FinanceState;financeBase.current=data;setState(data);setLoaded(true);setRangeReload(value=>value+1);}catch(e){setError((e as Error).message);setLoaded(previous=>previous&&targetYear===financeBase.current.year&&!(e instanceof ApiError&&[401,403].includes(e.status||0)));}finally{setBusy(false);}}
  useEffect(()=>{if(!initialState&&(active||!loaded))void load(year);},[year,initialState,active]);
  useEffect(()=>{const refresh=()=>{void load(year);};window.addEventListener('sur-finance-updated',refresh);return()=>window.removeEventListener('sur-finance-updated',refresh);},[year]);
  useEffect(()=>{const before=(e:BeforeUnloadEvent)=>{if(busy||editing&&(editing.kind!=='sale'||!!editing.createdAt||!!editing.source||!!draftError)){e.preventDefault();}};window.addEventListener('beforeunload',before);return()=>window.removeEventListener('beforeunload',before);},[editing,busy,draftError]);
  async function command(data:Record<string,unknown>,message:string){setBusy(true);setError('');setNotice('');let outgoing:Record<string,unknown>|null=null;try{
    const target=String((data.entry as FinanceEntry|undefined)?.id||data.id||''),targeted=['saveEntry','voidEntry','restoreEntry'].includes(String(data.action));
    const baseEntry=target===editing?.id?entryBase.current:state.entries.find(row=>row.id===target)||null;
    const scope=target===editing?.id?editingScope.current:{generation:state.generation||'legacy',resetMarker:state.resetMarker||'legacy'};
    const baseValue=financeTarget(financeBase.current,data);
    outgoing={...data,version:state.version,...scope,...(targeted?{baseEntry}:{}),...(baseValue!==undefined?{baseValue}:{})};
    if(!navigator.onLine)throw new TypeError('Sin conexión a Internet.');
    const next=await api(`admin/finance?year=${year}`,{method:'POST',body:JSON.stringify(outgoing)}) as FinanceState;
    financeBase.current=next;setState(next);setRangeReload(value=>value+1);setNotice(message);await onCatalogUpdated?.();return next;
  }catch(e){
    if(outgoing&&data.action==='saveEntry'&&!entryBase.current&&snapshotRef.current&&(!(e instanceof ApiError)||(e.status||0)>=500)){
      try{offline.enqueue({id:String(data.operationId),year,createdAt:new Date().toISOString(),command:outgoing as import('./useOfflineSales').QueuedSale['command'],draft:snapshotRef.current});setNotice('Venta guardada en este dispositivo. Se sincronizará al recuperar Internet.');return {...state,queued:true};}catch(storageError){setError((storageError as Error).message);return false;}
    }
    if(e instanceof ApiError&&e.code==='INSUFFICIENT_STOCK')operation.current={id:'',payload:''};
    if(e instanceof ApiError&&e.code==='ENTRY_CONFLICT'&&e.details?.currentEntry)setRemoteEntry(e.details.currentEntry);if(e instanceof ApiError&&['SALE_PRICE_CHANGED','SALE_UNIT_CHANGED'].includes(e.code||'')){if(e.details?.items)setPriceUpdate(e.details.items);await onCatalogUpdated?.();}setError((e as Error).message);return false;}finally{setBusy(false);}}
  const configuredMethods=paymentMethods(state.settings) as import('../lib/finance-types').PaymentMethod[];
  const activeMethods=configuredMethods.filter(m=>m.active);
  const availableMethods:{id:string;name:string}[]=[...activeMethods,...configuredMethods.filter(m=>!m.active&&editing?.payments.some(p=>p.method===m.id))];
  for(const payment of editing?.payments||[])if(!availableMethods.some(method=>method.id===payment.method))availableMethods.push({id:payment.method,name:paymentLabel(payment,state.settings)});
  const paymentKeys=selectedMethods.filter(id=>id===primaryMethod||combine);
  const methodName=(id:string)=>{const original=editing?.payments.find(p=>p.method===id);return original?paymentLabel(original,state.settings):configuredMethods.find(m=>m.id===id)?.name||id;};
  const couponDiscount=editing?.discount&&!('source' in editing.discount)?editing.discount:undefined;
  const pricing=editing?.kind==='sale'?salePricing({items:saleMode==='items'?editing.items||[]:null,discount:couponDiscount,manual:discountInput,subtotalInput:amount,payments}):null;
  const automaticAmount=saleMode==='items'||!!discountInput.type;
  const effectivePayments=primaryMethod&&automaticAmount&&!combine?{[primaryMethod]:pricing?.totalCents==null?'':centsInput(pricing.totalCents)}:payments;
  function markAdded(key:string){setRecentItemKeys(keys=>[key,...keys.filter(item=>item!==key)]);}
  function edit(entry:FinanceEntry,source:FinanceState=state){
    setPriceUpdate(null);setRemoteEntry(null);setSaleStep('products');setReceiptAfterSave(false);setCashReceived('');setCashCalculatorOpen(false);
    entryBase.current=source.entries.find(row=>row.id===entry.id)||null;editingScope.current={generation:source.generation||'legacy',resetMarker:source.resetMarker||'legacy'};operation.current={id:'',payload:''};
    setRecentItemKeys([]);setPrimaryMethod(entry.payments[0]?.method||(!entry.createdAt?source.settings.defaultPaymentMethod||'':''));setCombine(entry.payments.length>1);setSelectedMethods(entry.payments.length?entry.payments.map(p=>p.method):source.settings.defaultPaymentMethod?[source.settings.defaultPaymentMethod]:[]);
    const savedManual=entry.discount&&'source' in entry.discount?entry.discount:null;
    setDiscountInput(savedManual?{type:savedManual.type,value:centsInput(savedManual.value)}:noDiscount);
    setSaleMode(entry.items?.length||(!entry.createdAt&&!entry.source)?'items':'amount');setEditing({...entry,items:entry.items||[]});setAmount(savedManual?centsInput(savedManual.subtotalCents):entry.amountCents?centsInput(entry.amountCents):'');setPayments(Object.fromEntries(entry.payments.map(p=>[p.method,centsInput(p.grossCents)])));setError('');
  }
  function resumeSale(id:string){
    if(snapshotRef.current&&!saveDraft(snapshotRef.current))return;
    const draft=openDraft(id);if(!draft)return;
    edit(draft.entry);entryBase.current=null;editingScope.current={generation:draft.generation,resetMarker:draft.resetMarker};operation.current={id:draft.operationId||'',payload:draft.operationPayload||'',allowStockShortfall:draft.allowStockShortfall};
    setSaleStep(draft.step==='checkout'?'checkout':'products');setReceiptAfterSave(draft.receipt===true);setPayments(draft.payments);setAmount(draft.amount);setDiscountInput(draft.discountInput||noDiscount);setSaleMode(draft.saleMode);setPrimaryMethod(draft.primaryMethod);setCombine(draft.combine);setSelectedMethods(draft.selectedMethods);setRecentItemKeys(draft.recentKeys);setCashReceived(typeof draft.cashReceived==='string'?draft.cashReceived:'');setCashCalculatorOpen(draft.cashCalculatorOpen===true);
    const nextYear=Number(draft.entry.date.slice(0,4));if(nextYear!==year){setLoaded(false);setYear(nextYear);}setView('entries');
  }
  function goToCheckout(){if(saleMode==='items'&&!editing?.items?.length){setError('Agregá al menos un producto para continuar.');return;}const invalid=document.querySelector<HTMLInputElement>('.sale-register-dialog .sale-entry-products input:invalid');if(invalid){invalid.reportValidity();return;}setError('');setSaleStep('checkout');}
  function closeEditor(){if(snapshotRef.current&&!saveDraft(snapshotRef.current))return;setEditing(null);}
  function cancelSale(id:string){if(!window.confirm('¿Cancelar esta venta en curso y borrar su progreso? No se registrará un cobro.'))return;if(removeDraft(id)&&editing?.id===id){snapshotRef.current=null;setEditing(null);}}
  async function beginEntry(kind:FinanceEntry['kind'],date=newEntryDate){
    if(snapshotRef.current&&!saveDraft(snapshotRef.current))return;
    const targetYear=Number(date.slice(0,4));
    let source=state;
    if(!loaded||targetYear!==year){
      setBusy(true);
      try{
        source=await api(`admin/finance?year=${targetYear}`) as FinanceState;
        financeBase.current=source;
        setState(source);
        setYear(targetYear);
        setLoaded(true);
      }catch(e){
        const message=(e as Error).message;
        setError(message);
        return message;
      }finally{setBusy(false);}
    }
    edit({...fresh(kind),date},source);
  }
  function newSale(){void beginEntry('sale');}
  async function openQuickSale(){
    setQuickSaleError('');
    const message=await beginEntry('sale',arToday());
    if(message)setQuickSaleError(message);
  }
  function choosePayment(id:string){
    if(combine&&!window.confirm('Cambiar el medio principal reinicia la división del pago. ¿Continuar?'))return;
    setCashReceived('');setCashCalculatorOpen(false);setPrimaryMethod(id);setCombine(false);setSelectedMethods(id?[id]:[]);setPayments(id?{[id]:effectivePayments[primaryMethod]||''}:{});
  }
  function splitPayment(split:boolean){
    setCombine(split);
    setPayments(split?effectivePayments:primaryMethod?{[primaryMethod]:effectivePayments[primaryMethod]||''}:{});
    if(!split)setSelectedMethods(primaryMethod?[primaryMethod]:[]);
    if(!split&&primaryMethod!=='cash'){setCashReceived('');setCashCalculatorOpen(false);}
  }
  function changeItems(items:SaleItem[]){if(editing)setEditing({...editing,items});}
  function changeDiscountType(type:DiscountInput['type']){
    if(saleMode==='amount'){
      if(type&&!discountInput.type)setAmount(pricing?.subtotalCents?centsInput(pricing.subtotalCents):'');
      if(!type&&primaryMethod&&!combine)setPayments({[primaryMethod]:amount});
    }
    setDiscountInput({type,value:''});
  }
  const draftSnapshot:SaleDraft|null=editing?.kind==='sale'&&!editing.createdAt&&!editing.source?{entry:editing,payments,amount,discountInput,saleMode,primaryMethod,combine,selectedMethods,cashReceived,cashCalculatorOpen,recentKeys:recentItemKeys,step:saleStep,receipt:receiptAfterSave,...editingScope.current,operationId:operation.current.id,operationPayload:operation.current.payload,...(operation.current.allowStockShortfall===undefined?{}:{allowStockShortfall:operation.current.allowStockShortfall})}:null;
  snapshotRef.current=draftSnapshot;
  const draftJSON=JSON.stringify(draftSnapshot);
  useEffect(()=>{const draft=JSON.parse(draftJSON) as SaleDraft|null;if(draft)saveDraft(draft);},[draftJSON,saveDraft]);
  useEffect(()=>{const flush=()=>{if(snapshotRef.current)saveDraft(snapshotRef.current);};window.addEventListener('pagehide',flush);return()=>window.removeEventListener('pagehide',flush);},[saveDraft]);
  async function saveEntry(e:React.FormEvent){e.preventDefault();if(!editing||submittingEntry.current)return;submittingEntry.current=true;try{
    if(!loaded)throw Error('Esperá a que se cargue el registro de ventas.');
    if(pricing?.error)throw Error(pricing.error);
    if(editing.credit)throw Error('Los fiados se cargan desde la sección Fiados. Este borrador se conserva para que puedas trasladar su detalle.');
    if(editing.kind==='sale'&&!primaryMethod&&(!pricing?.discount||pricing.totalCents!==0))throw Error('Elegí el medio de pago de esta venta.');
    if(editing.kind==='sale'&&saleMode==='items'&&!editing.items?.length)throw new Error('Agregá al menos un producto o elegí Solo importe.');
    const entry={...editing,discount:couponDiscount||pricing?.discount||null,items:editing.kind==='sale'&&saleMode==='items'?editing.items:[],amountCents:editing.kind==='sale'?0:amountCents(amount),payments:editing.kind==='sale'?paymentLines(effectivePayments):[]};
    normalizeEntry(entry,state.settings,year,entryBase.current,false,catalog.products,null);
    const submitter=(e.nativeEvent as SubmitEvent).submitter;
    const showReceipt=receiptAfterSave||submitter instanceof HTMLButtonElement&&submitter.value==='receipt';
    const payload=JSON.stringify(entry);if(operation.current.payload!==payload)operation.current={id:crypto.randomUUID(),payload,...(entry.kind==='sale'?{allowStockShortfall:true}:{})};
    if(snapshotRef.current){const snapshot={...snapshotRef.current,operationId:operation.current.id,operationPayload:payload,...(operation.current.allowStockShortfall===undefined?{}:{allowStockShortfall:operation.current.allowStockShortfall})};snapshotRef.current=snapshot;if(!saveDraft(snapshot))throw Error('No se pudo conservar el progreso. Descargá una copia antes de continuar.');}
    const next=await command({action:'saveEntry',entry,operationId:operation.current.id,...(operation.current.allowStockShortfall===undefined?{}:{allowStockShortfall:operation.current.allowStockShortfall})},'Movimiento guardado.');
    if(next){
      if('queued' in next){removeDraft(entry.id);snapshotRef.current=null;setEditing(null);return;}
      if(snapshotRef.current)removeDraft(entry.id);snapshotRef.current=null;setEditing(null);setView('entries');
      if(entry.kind==='sale'&&entry.saleScope!=='daily'){
        const saved=next.entries.find(row=>row.id===entry.id);
        if(saved){if(saved.amountCents>0)setBillingPrompt({entry:saved,showReceipt});else if(showReceipt)setReceipt(saved);}
      }
    }
  }catch(e){setError((e as Error).message);}finally{submittingEntry.current=false;}}
  let preview:{grossCents:number;feeCents:number;netCents:number}|null=null,previewError='';
  if(editing?.kind==='sale'&&!editing.credit&&!pricing?.error){try{const entry=normalizeEntry({...editing,items:saleMode==='items'?editing.items:[],discount:couponDiscount||pricing?.discount||null,payments:paymentLines(effectivePayments)},state.settings,year,state.entries.find(e=>e.id===editing.id)||null,false,catalog.products);preview=entryTotals(entry);}catch(e){previewError=(e as Error).message;}}
  async function importFile(file:File){setBusy(true);setError('');setImported(null);setConfirmed(false);try{const result=await readFinanceFile(file,{year:importYear,summaryBasis:basis}) as FinanceImport;if(result.year!==year)throw new Error('Elegí el mismo año en el panel y en la importación.');setImported(result);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  const isDaily=periodMode==='day',dailyStats=isDaily?dayReport(state,dayDate):isRange&&selectedRange&&rangeReady&&!rangeError?financeRangeReport(reportStates,selectedRange.from,selectedRange.to):null;
  const report=dailyStats||financeReport(state,month),annual=financeReport(state,'all');
  const newEntryDate=isDaily?dayDate:isRange?arToday():year===Number(arToday().slice(0,4))?arToday():`${year}-01-01`;
  const resetPhrase=resetScope==='all'?'BORRAR TODA LA GESTION':`BORRAR ${year}`;
  const movementKey=JSON.stringify([year,month,periodMode,dayDate,weekAnchor,rangeFrom,rangeTo,movementKind,filter,showVoided]);
  const movementLimit=movementWindow.key===movementKey?movementWindow.limit:50;
  const entries:FinanceEntry[]=filterFinanceMovements(isRange?reportStates:state,{period:isRange&&selectedRange?selectedRange:isDaily?dayDate:month,kind:movementKind,query:filter,showVoided});
  const fiscalYears=isRange&&selectedRange?rangeYears(selectedRange):[year];
  const generation=state.generation||'legacy';
  const invoiceScope=active&&loaded&&view==='entries'&&rangeReady&&!rangeError&&entries.some(entry=>entry.kind==='sale')
    ?`admin/fiscal?scope=movements&year=${fiscalYears[0]}&through=${fiscalYears.at(-1)}&generation=${encodeURIComponent(generation)}`:'';
  const lookupKey=`${invoiceScope}/${state.version}/${rangeReload}`;
  useEffect(()=>{
    if(!invoiceScope)return;
    const controller=new AbortController();
    api(invoiceScope,{signal:controller.signal})
      .then(data=>{if(!controller.signal.aborted)setFiscalLookup({key:lookupKey,data});})
      .catch(error=>{if(!controller.signal.aborted)setFiscalLookup({key:lookupKey,error:error.message});});
    return()=>controller.abort();
  },[invoiceScope,lookupKey]);
  const fiscalResult=invoiceScope&&fiscalLookup?.key===lookupKey?fiscalLookup:null;
  const fiscalBySale=new Map<string,FiscalMovementStatus[]>();
  for(const record of fiscalResult?.data?.records||[]){
    const key=`${record.year}/${record.saleId}`;
    fiscalBySale.set(key,[...(fiscalBySale.get(key)||[]),record]);
  }
  const discrepancies=annual.months.filter(m=>m.reference&&m.source==='daily'&&m.daily.grossCents>0&&Math.abs(m.referenceDifferenceCents||0)>1);
  const selected=isDaily||isRange||month==='all'?null:monthReport(state,Number(month));
  const periodLabel=isRange?(selectedRange?`${periodMode==='week'?'Semana · ':''}${selectedRange.from.split('-').reverse().join('/')} al ${selectedRange.to.split('-').reverse().join('/')}`:'Elegí las fechas'):isDaily?dayDate.split('-').reverse().join('/'):month==='all'?String(year):`${monthNames[Number(month)-1]} ${year}`;
  const merchandiseExpense=editing?.kind==='expense'&&/^mercader[ií]a$/i.test(editing.category.trim());
  const entryMetadata=editing&&(<MobileDetails className="sale-metadata" collapsedOnDesktop={editing.kind==='sale'} collapsedOnMobile={editing.kind==='sale'} summary={<><span>{editing.kind==='sale'?'Cliente y fecha':'Fecha y descripción'} · {editing.date.split('-').reverse().join('/')}</span><span className="disclosure-action">Editar</span></>}><div className="settings-grid"><label className="form-label">{editing.precision==='month'?'Mes del importe (sin día conocido)':'Fecha'}<input type={editing.precision==='month'?'month':'date'} required value={editing.precision==='month'?editing.date.slice(0,7):editing.date} onChange={e=>setEditing({...editing,date:e.target.value+(editing.precision==='month'?'-01':'')})}/></label>{editing.kind==='sale'&&<label className="form-label">Qué estás registrando<select value={editing.saleScope||'single'} onChange={e=>{const scope=e.target.value as 'single'|'daily';setEditing({...editing,saleScope:scope,...(scope==='daily'?{items:[]}: {})});if(scope==='daily'){setSaleMode('amount');setDiscountInput(noDiscount);setPayments(effectivePayments);}}}><option value="single">Una venta individual</option>{!couponDiscount&&<option value="daily">El total de ventas del día</option>}</select></label>}{editing.kind!=='sale'&&<><label className="form-label">Categoría<input list="expense-categories" required value={editing.category} onChange={e=>setEditing({...editing,category:e.target.value})}/></label><datalist id="expense-categories">{expenseCategories.map(c=><option key={c}>{c}</option>)}</datalist></>}</div><label className="form-label">Descripción<input required maxLength={120} placeholder={editing.kind==='expense'?(merchandiseExpense?'Ej.: Distribuidora Sur':'Ej.: alquiler del local'):'Descripción del movimiento'} aria-describedby={editing.kind==='expense'?'expense-description-help':undefined} value={editing.title} onChange={e=>setEditing({...editing,title:e.target.value})}/></label>{editing.kind==='expense'&&<p id="expense-description-help" className="small-note">{merchandiseExpense?'Escribí el nombre del proveedor. Si ya marcaste la compra como pagada en Compras, el gasto se suma automáticamente; no lo cargues otra vez.':'Escribí el concepto del gasto, por ejemplo alquiler, luz o mantenimiento.'}</p>}{editing.kind==='sale'&&<><CustomerPicker value={editing.customerId} onSelect={contact=>setEditing({...editing,customerId:contact?.id||'',customer:contact?.name||'',customerPhone:contact?.phone||'',customerAddress:contact?.address||''})}/><label className="form-label">Nombre para esta venta (opcional)<input maxLength={120} value={editing.customer||''} onChange={e=>setEditing({...editing,customer:e.target.value})}/></label></>}</MobileDetails>);
  const entryActions=editing&&<><MobileDetails className="sale-notes" collapsedOnDesktop={editing.kind==='sale'} summary={<span>{editing.notes?'Notas · con información':'Agregar notas (opcional)'}</span>}><label className="form-label">Notas<textarea maxLength={500} value={editing.notes} onChange={e=>setEditing({...editing,notes:e.target.value})}/></label></MobileDetails>{editing.kind!=='sale'&&<div className="sale-desktop-actions"><button className="button primary full" disabled={busy} type="submit">{busy?'Guardando…':'Guardar movimiento'}<Icon name="check"/></button><button className="text-link cancel-edit" type="button" disabled={busy} onClick={closeEditor}>Descartar edición</button></div>}</>;
  return <>
    {quickSaleTarget&&createPortal(<div className="admin-quick-sale">
      {!active&&quickSaleError&&<p className="error-box" role="alert">{quickSaleError}</p>}
      <button className="button primary" type="button" aria-haspopup="dialog" disabled={busy||suspended} onClick={()=>void openQuickSale()}>
        <Icon name="plus" size={20}/><span>Registrar venta</span>
      </button>
    </div>,quickSaleTarget)}
    {unknownCode&&<div className="modal-overlay"><section className="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="unknown-code-title"><h2 id="unknown-code-title">Producto no encontrado, ¿querés añadirlo?</h2><p>Código: {unknownCode}. La venta actual se conserva mientras completás el producto.</p>{error&&<p className="error-box" role="alert">{error}</p>}<div className="modal-actions"><button type="button" className="button outline" onClick={()=>setUnknownCode(null)}>Volver a la venta</button><button type="button" className="button primary" onClick={()=>{try{if(!onCreateProduct)throw Error('Agregá el producto desde el catálogo.');onCreateProduct(unknownCode);setUnknownCode(null);}catch(e){setError((e as Error).message);}}}>Sí, añadir producto</button></div></section></div>}
    {!active&&notice&&<p className="success-box" role="status">{notice}</p>}{!active&&error&&!editing&&!billingPrompt&&!fiscalEntry&&<p className="error-box" role="alert">{error}</p>}
    <OfflineSalesStatus queue={offline} onRecover={async row=>{try{const draft=await offline.recover(row);edit(draft.entry);editingScope.current={generation:draft.generation,resetMarker:draft.resetMarker};setPayments(draft.payments);setDiscountInput(draft.discountInput||noDiscount);setPrimaryMethod(draft.primaryMethod);setSelectedMethods(draft.selectedMethods);setCombine(draft.combine);setSaleMode(draft.saleMode);setAmount(draft.amount);setCashReceived(typeof draft.cashReceived==='string'?draft.cashReceived:'');setCashCalculatorOpen(draft.cashCalculatorOpen===true);setSaleStep('products');}catch(e){setError((e as Error).message);}}}/>
    <section className="finance-panel" hidden={!active}>
    <div className="finance-heading"><div><p>Los pedidos de WhatsApp se incluyen al confirmar su cobro.</p></div><button className="button outline" disabled={busy} onClick={()=>void load()}>Actualizar datos</button></div>
    <details className="sale-drafts-panel" aria-label="Ventas en curso" open={drafts.length>0?true:undefined}><summary>Ventas en curso <strong>{drafts.length}</strong></summary><p className="small-note">Las ventas en curso se guardan en este navegador. No registran cobros ni reservan stock.</p>{drafts.length?<div className="sale-draft-list">{drafts.map(({draft,updatedAt})=><article key={draft.entry.id}><div><strong>{draft.entry.customer||`Venta ${draft.entry.id.slice(0,6)}`}</strong><small>{saleDraftLabel(draft)} · {new Date(updatedAt).toLocaleString('es-AR')}</small></div><button type="button" className="button outline" disabled={busy} onClick={()=>resumeSale(draft.entry.id)}>Retomar</button><button type="button" className="text-link danger" disabled={busy} onClick={()=>{openDraft(draft.entry.id);cancelSale(draft.entry.id);}}>Cancelar venta</button></article>)}</div>:<p className="small-note">No hay ventas pendientes en este navegador.</p>}</details>
    <div className="finance-actions"><button className="button primary" disabled={!loaded||busy} onClick={newSale}><Icon name="plus"/>Registrar venta</button><button className="button outline" disabled={!loaded||busy} onClick={()=>void beginEntry('expense')}>Cargar gasto</button></div>
    <MobileDetails className="finance-period-controls" summary={<><span>Período: <strong>{periodLabel}</strong></span><span className="disclosure-action">Cambiar</span></>}><div className="finance-controls"><label>Año<select aria-label="Año de gestión" value={year} disabled={busy||!!editing} onChange={e=>{setYear(Number(e.target.value));setState(emptyFinance(Number(e.target.value)) as FinanceState);setLoaded(false);setSelectedDay(`${e.target.value}-01-01`);setImportYear(Number(e.target.value));setImported(null);setRestoreData(null)}}>{Array.from({length:12},(_,i)=>Number(arToday().slice(0,4))-5+i).map(y=><option key={y}>{y}</option>)}</select></label><label>Vista<select aria-label="Vista de gestión" value={periodMode} onChange={e=>setPeriodMode(e.target.value)}><option value="period">Mes / año</option><option value="day">Día</option><option value="week">Semana (lunes a domingo)</option><option value="range">Entre fechas</option></select></label>{periodMode==='week'?<div className="finance-week-picker"><label>Una fecha de la semana<input aria-label="Fecha de la semana" type="date" min="2020-01-06" max="2100-12-26" value={weekAnchor} onChange={e=>setWeekAnchor(e.target.value)}/></label><div className="finance-week-arrows"><button type="button" className="button outline" aria-label="Semana anterior" disabled={!weekAnchor||weekAnchor<='2020-01-06'} onClick={()=>setWeekAnchor(shiftDate(weekAnchor,-7))}>←</button><button type="button" className="button outline" aria-label="Semana siguiente" disabled={!weekAnchor||weekAnchor>='2100-12-26'} onClick={()=>setWeekAnchor(shiftDate(weekAnchor,7))}>→</button></div></div>:periodMode==='range'?<div className="finance-range-picker"><label>Desde<input aria-label="Movimientos desde" type="date" min="2020-01-01" max="2100-12-31" value={rangeFrom} onChange={e=>setRangeFrom(e.target.value)}/></label><label>Hasta<input aria-label="Movimientos hasta" type="date" min="2020-01-01" max="2100-12-31" value={rangeTo} onChange={e=>setRangeTo(e.target.value)}/></label></div>:isDaily?<label className="finance-date-field">Fecha<input aria-label="Día de gestión" type="date" min={`${year}-01-01`} max={`${year}-12-31`} value={dayDate} onChange={e=>{const value=e.target.value;if(value&&value.startsWith(`${year}-`)){setSelectedDay(value);setMonth(value.slice(5,7));}}}/></label>:<label>Período<select aria-label="Período de gestión" value={month} onChange={e=>setMonth(e.target.value)}><option value="all">Todo el año</option>{monthNames.map((m,i)=><option key={m} value={String(i+1).padStart(2,'0')}>{m}</option>)}</select></label>}</div></MobileDetails>
    {error&&<div className="error-box" role="alert">{error}<button className="text-link" onClick={()=>void load()}>Actualizar datos guardados</button></div>}{notice&&<div className="success-box" role="status">{notice}</div>}
    <PanelNavigation className="finance-tabs" label="Secciones de ventas y gastos" value={view} items={[['summary','Resumen'],['entries','Movimientos'],['products','Productos vendidos'],['import','Importar Excel'],['config','Comisiones y presupuesto']]} onChange={id=>{setView(id);setError('');}}/>
    {!loaded?<div className="empty-state">{busy?'Cargando registros…':'Actualizá los datos para comenzar.'}</div>:isRange&&['summary','entries','products'].includes(view)&&(!rangeReady||!!rangeError)?<div className={rangeError?'error-box':'empty-state'} role={rangeError?'alert':'status'}>{rangeError||'Cargando todos los años del período…'}</div>:<>
    {view==='summary'&&<><div className="finance-period"><h3>{periodLabel}</h3><small>Datos guardados {state.updatedAt?new Date(state.updatedAt).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'}):'· todavía sin movimientos'}</small></div><div className="finance-metrics"><article><span>{isDaily?'Ingresos netos con fecha':'Ingresos netos registrados'}</span><strong>{display(report.netCents)}</strong><small>{isDaily?'Ventas netas + otros ingresos del día':'Ventas netas + otros ingresos'}</small></article><article><span>Comisiones</span><strong>{display(report.feeCents)}</strong><small>Importes calculados al registrar cada venta</small></article><article><span>Gastos registrados</span><strong>{display(report.expenseCents)}</strong><small>Incluye mercadería y retiros cargados</small></article><article className="balance-metric"><span>Diferencia de ingresos y gastos</span><strong>{display(report.balanceCents)}</strong><small>Ingresos netos menos gastos del período</small></article></div><p className="small-note">Ventas brutas: {display(report.grossCents)}. Los resúmenes históricos netos no permiten reconstruir el bruto ni sus comisiones. La diferencia de movimientos no mide la ganancia sobre el stock vendido.</p>
    {dailyStats&&(dailyStats.undatedExpenseCents>0||dailyStats.undatedIncomeCents>0||dailyStats.usesMonthlySummary)&&<div className="warning-box"><strong>En los meses parciales se incluyen los importes con fecha exacta.</strong>{dailyStats.undatedExpenseCents>0&&<p>Gastos de meses parciales sin día conocido: {money(dailyStats.undatedExpenseCents)}. Se conservan en el resumen mensual.</p>}{dailyStats.undatedIncomeCents>0&&<p>Ingresos de meses parciales sin día conocido: {money(dailyStats.undatedIncomeCents)}.</p>}{dailyStats.usesMonthlySummary&&<p>Hay meses parciales que usan un resumen histórico. Se muestra el detalle con fecha disponible y se conserva el total mensual sin repartirlo entre días.</p>}</div>}
    {dailyStats&&dailyStats.entryCount===0&&<p className="small-note">No hay movimientos para este período.</p>}
    {selected?.reference&&<div className="finance-reference"><div><strong>Fuente de ventas de {periodLabel}</strong><p>Diario: {money(selected.reference.basis==='net'?selected.daily.netCents:selected.daily.grossCents)} · Resumen del Excel: {money(selected.reference.amountCents)} ({selected.reference.basis==='net'?'neto':'bruto'}).</p><p>Diferencia: {money(selected.referenceDifferenceCents||0)}. Se usa una sola fuente para evitar duplicaciones.</p><button className="text-link" onClick={()=>setSummaryEditing({month:selected.month,value:centsInput(selected.reference!.amountCents),basis:selected.reference!.basis})}>Corregir resumen histórico</button></div><label>Usar para el total<select aria-label="Fuente de ventas del mes" value={selected.source} disabled={busy} onChange={e=>void command({action:'monthSource',month:selected.month,source:e.target.value},'Fuente mensual actualizada.')}><option value="daily">Registro diario</option><option value="summary">Resumen histórico mensual</option></select></label></div>}
    {!isRange&&discrepancies.length>0&&<div className="warning-box"><strong>Hay diferencias con el presupuesto importado.</strong><p>El total utiliza el registro diario. Revisá la conciliación de cada mes:</p>{discrepancies.map(m=><button key={m.month} className="text-link" onClick={()=>{setPeriodMode('period');setMonth(m.month.slice(5,7))}}>{monthNames[Number(m.month.slice(5,7))-1]} · diferencia {money(m.referenceDifferenceCents||0)}</button>)}</div>}{isRange&&<button type="button" className="button outline range-view-movements" onClick={()=>setView('entries')}>Ver movimientos de este período</button>}{!isRange&&<div className="finance-annual"><h3>Resumen de {year}</h3><ReportTable label="Resumen anual de ventas y gastos"><table><thead><tr><th>Mes</th><th>Fuente de ventas</th><th>Ingresos netos</th><th>Gastos</th><th>Diferencia</th><th>Presupuesto de gastos</th></tr></thead><tbody>{annual.months.map(m=><tr key={m.month}><td><button className="text-link" onClick={()=>{setPeriodMode('period');setMonth(m.month.slice(5,7))}}>{monthNames[Number(m.month.slice(5,7))-1]}</button></td><td>{m.source==='summary'?'Histórico mensual':'Registro diario'}</td><td>{display(m.netCents)}</td><td>{money(m.expenseCents||0)}</td><td>{display(m.balanceCents)}</td><td>{m.budgetCents?`${money(m.budgetCents)} · ${m.expenseCents>m.budgetCents?'Excedido':'Dentro del previsto'}`:'Sin definir'}</td></tr>)}</tbody><tfoot><tr><th>Total</th><td></td><td>{display(annual.netCents)}</td><td>{display(annual.expenseCents)}</td><td>{display(annual.balanceCents)}</td><td>{display(annual.budgetCents)}</td></tr></tfoot></table></ReportTable><p className="small-note">Saldo inicial del año: {money(state.settings.openingCents)}. Saldo acumulado según registros: {annual.balanceCents===null?'pendiente de completar comisiones':money(state.settings.openingCents+annual.balanceCents)}. Los cobros con tarjeta o QR reflejan el neto calculado; no verifican la acreditación bancaria.</p></div>}
    {!isRange&&!state.entries.length&&!Object.keys(state.monthlySales).length&&<div className="empty-state"><Icon name="leaf" size={30}/><h3>El registro empieza acá.</h3><p>Importá tus dos planillas desde la pestaña Importar Excel o cargá el primer movimiento.</p><button className="button outline" onClick={()=>setView('import')}>Importar las planillas</button></div>}</>}
    {view==='products'&&<ProductSalesReport state={isRange?reportStates:state} period={isRange&&selectedRange?selectedRange:isDaily?dayDate:month} label={periodLabel}/>}
    {view==='entries'&&<>
      <div className="finance-movement-filter">
        <div className="finance-movement-types" role="group" aria-label="Tipo de movimiento">
          {[['all','Todos'],['income','Ingresos'],['expense','Gastos']].map(([value,label])=><button type="button" key={value} aria-pressed={movementKind===value} onClick={()=>setMovementKind(value)}>{label}</button>)}
        </div>
        <p className="small-note">Ingresos incluye ventas y otros ingresos. <span>{entries.length} {entries.length===1?'movimiento':'movimientos'} · {periodLabel}</span></p>
      </div>
      <div className="finance-entry-tools">
        <div className="search-box"><Icon name="search"/><input aria-label="Buscar movimientos" placeholder="Descripción, categoría o fecha…" value={filter} onChange={e=>setFilter(e.target.value)}/></div>
        <button className="button outline" disabled={busy} onClick={()=>void beginEntry('income')}>Otro ingreso</button>
        <label className="check-label"><input type="checkbox" checked={showVoided} onChange={e=>setShowVoided(e.target.checked)}/>Ver anulados</label>
      </div>
      {invoiceScope&&!fiscalResult&&<p className="small-note" role="status">Comprobando el estado de las facturas…</p>}
      {fiscalResult?.error&&<div className="warning-box" role="alert">No se pudo comprobar el estado de las facturas. <button type="button" className="text-link" onClick={()=>setRangeReload(value=>value+1)}>Reintentar consulta</button></div>}
      <div className="finance-entry-list">{entries.slice(0,movementLimit).map(e=>{
        const totals=entryTotals(e),saleYear=Number(e.date.slice(0,4));
        const statuses=fiscalBySale.get(`${saleYear}/${e.id}`)||[];
        const production=statuses.find(record=>record.environment==='production'&&record.status==='authorized');
        const trial=statuses.find(record=>record.environment==='homologation'&&record.status==='authorized');
        const invoice=production||trial;
        const activeRecord=statuses.find(record=>record.environment===fiscalResult?.data?.environment);
        const pendingInvoice=activeRecord?.status==='pending';
        const fiscalLocked=statuses.some(record=>record.status==='authorized'||record.status==='pending'||record.needsRecovery);
        const eligible=e.kind==='sale'&&e.amountCents>0&&!e.voided&&e.saleScope!=='daily'&&e.precision!=='month';
        let fiscalAction:string|null=null;
        if(pendingInvoice)fiscalAction='Consultar factura pendiente';
        else if(production?.needsRecovery||activeRecord?.needsRecovery)fiscalAction='Completar registro fiscal';
        else if(eligible&&!production&&activeRecord?.status==='rejected')fiscalAction='Revisar factura rechazada';
        else if(eligible&&fiscalResult?.data&&!production&&!activeRecord)fiscalAction='Facturar ARCA';
        const openFiscal=()=>setFiscalEntry(e);
        return <article className={`finance-entry ${e.voided?'voided':''}`} key={`${saleYear}/${e.id}`}>
          <div className="entry-date">
            <strong>{e.precision==='month'?monthNames[Number(e.date.slice(5,7))-1]:e.date.split('-').reverse().join('/')}</strong>
            <small>{e.precision==='month'?'Importe mensual':e.kind==='sale'&&e.saleScope==='daily'?'Total diario':'Fecha del movimiento'}</small>
          </div>
          <div className="entry-info">
            <h4>{e.title} {e.voided&&<span>Anulado</span>}</h4>{e.credit&&<span className="entry-account-tag">Venta fiada · cobros en Gestión</span>}
            <small>{e.category} · {e.kind==='sale'?(e.credit?'Fiado':'Venta confirmada'):e.kind==='expense'?'Gasto':'Otro ingreso'}</small>
            {invoice&&<div className="entry-fiscal-tags"><span className={`entry-fiscal-tag ${invoice.environment}`}>
              {production?'Factura confirmada':'Factura de prueba confirmada'} · C {invoice.label}
            </span></div>}
            {pendingInvoice&&<div className="entry-fiscal-tags"><span className="entry-fiscal-tag pending">Factura pendiente</span></div>}
            {!production&&activeRecord?.status==='rejected'&&<div className="entry-fiscal-tags"><FiscalStatus status="rejected" environment={activeRecord.environment}/></div>}
            {!!e.items?.length&&<ul className="entry-product-lines">{e.items.map(i=><li key={optionKey(i.productId,i.variantId)}>{[i.name,soldQuantity(i),money(i.totalCents)].filter(Boolean).join(' · ')}</li>)}</ul>}
            {!!e.stockAdjustments?.length&&<details className="movement-stock-details"><summary>Stock adicional registrado</summary><p>Al vender se incorporaron existencias que no estaban cargadas:</p>{e.stockAdjustments.map((adjustment,index)=><p key={`${adjustment.key}-${index}`}>{adjustment.name} · +{adjustment.quantity.toLocaleString('es-AR')} {adjustment.unit==='g'?'g':'unidades'}</p>)}</details>}
            {!!e.stockEffects?.some(effect=>effect.lotAllocations?.length)&&<details><summary>Lotes descontados</summary>{e.stockEffects.map((effect,i)=>effect.lotAllocations?.map(lot=><p key={i+lot.lotId}>{effect.name} · {lot.code} · {lot.quantity} {effect.unit==='g'?'g':'unidades'}{lot.expiresOn?` · vence ${lot.expiresOn.split('-').reverse().join('/')}`:' · sin fecha'}</p>))}</details>}
            {e.customer&&<p>Cliente: {e.customer}</p>}{e.settlement&&<p><strong>Fiado saldado · Venta: {money(e.amountCents)}</strong><br/>Abonos anteriores: {money(e.settlement.priorCents)} · Cobrado ahora: {money(e.amountCents-e.settlement.priorCents)}</p>}
            {e.discount&&<p>{discountLine(e.discount).name} · −{money(e.discount.amountCents)} · {e.credit?'Importe fiado':'Total cobrado'} {money(e.amountCents)}</p>}
            {e.credit?<p>Los ingresos se registran con cada cobro de este fiado.</p>:e.payments.length>0&&<p>{currentEntryPayments(e).map((p:Payment)=>`${paymentLabel(p,state.settings)}: ${money(p.grossCents)}`).join(' · ')}<br/>Comisiones: {money(totals.feeCents)} · Neto: {money(totals.netCents)}</p>}
            {e.source&&<small className="entry-source">{e.source}</small>}{e.notes&&<p>{e.notes}</p>}
            {!!e.history?.length&&<details><summary>Historial ({e.history.length})</summary>{e.history.slice().reverse().map((h,i)=><p key={i}>{new Date(h.at).toLocaleString('es-AR')} · Antes: {h.previous.title}, {money(h.previous.amountCents)}{h.previous.voided?' (anulado)':''}</p>)}</details>}
          </div>
          <strong className={e.kind==='expense'?'amount-out':'amount-in'}>{e.credit?'':e.kind==='expense'?'−':'+'}{money(e.credit?e.amountCents:e.kind==='expense'?e.amountCents:totals.netCents)}{e.credit&&<small className="entry-credit-label">Importe de la venta fiada</small>}</strong>
          <div className="entry-buttons">
            {invoice&&<FiscalPdfActions key={`${invoice.environment}/${invoice.label}`} downloadOnly label={production?'Descargar factura PDF':'Descargar PDF de prueba'} loadInvoice={async()=>{
              const data=await api(`admin/fiscal?year=${saleYear}&saleId=${encodeURIComponent(e.id)}&generation=${encodeURIComponent(generation)}&environment=${invoice.environment}`);
              return data.invoice;
            }}/>}
            {fiscalAction&&<button type="button" className="button outline entry-document-action" disabled={busy} onClick={openFiscal}>{fiscalAction}</button>}
            {e.kind==='sale'&&!e.voided&&e.saleScope!=='daily'&&<button type="button" className="button outline entry-document-action" disabled={busy} onClick={()=>setReceipt(e)}>Comprobante no fiscal</button>}
            {!fiscalLocked&&!e.credit&&!e.sourceType&&<>
              {!e.voided&&<button type="button" className="button outline" disabled={busy} aria-label={`Editar movimiento ${e.title}`} onClick={()=>edit(e,selectEntrySource(e))}><Icon name="edit" size={16}/>Editar</button>}
              <button type="button" className="button outline" disabled={busy} onClick={()=>{selectEntrySource(e);setPending({id:e.id,restore:!!e.voided});}}>{e.voided?'Restaurar':'Anular'}</button>
            </>}
          </div>
        </article>;
      })}</div>
      {entries.length>0&&<div className="admin-pagination"><span role="status">Mostrando {Math.min(movementLimit,entries.length)} de {entries.length} movimientos</span>{movementLimit<entries.length&&<button type="button" className="button outline" onClick={()=>setMovementWindow({key:movementKey,limit:movementLimit+50})}>Cargar 50 más</button>}</div>}
      {!entries.length&&<div className="empty-state">No hay movimientos para este filtro. Los resúmenes mensuales históricos se muestran en Resumen.</div>}
      <div className="backup-row"><button className="text-link" onClick={()=>downloadFile(`dietetica-sur-movimientos-${year}.csv`,csvFinance(state),'text/csv;charset=utf-8')}>Exportar movimientos del año CSV</button><button className="text-link" onClick={()=>downloadFile(`dietetica-sur-gestion-${year}.json`,JSON.stringify(state,null,2))}>Descargar respaldo del año</button></div>
    </>}
    {view==='import'&&<section className="finance-import"><h3>Traé tus registros de Excel.</h3><p>Se leen en tu dispositivo y se muestra una revisión antes de guardar los movimientos en el panel privado. No se publica el archivo original.</p><div className="settings-grid"><label className="form-label">Año real de los importes<input type="number" min={2020} max={2100} value={importYear} onChange={e=>{setImportYear(Number(e.target.value));setImported(null);setConfirmed(false)}}/></label><label className="form-label">Los ingresos del presupuesto representan<select value={basis} onChange={e=>{setBasis(e.target.value);setImported(null);setConfirmed(false)}}><option value="net">Neto recibido (formato de tu archivo)</option><option value="gross">Bruto, sin descontar comisiones</option></select></label></div><label className="upload-zone"><Icon name="upload" size={30}/><strong>{busy?'Leyendo archivo…':'Seleccionar planilla XLSX'}</strong><span>Registro diario de ventas o Presupuesto mensual/anual · hasta 5 MB</span><input type="file" accept=".xlsx" disabled={busy} onChange={e=>{if(e.target.files?.[0])void importFile(e.target.files[0]);e.target.value='';}}/></label>
    {imported&&<div className="import-review"><strong>{imported.source}</strong><p>{imported.payload.entries.filter(e=>e.kind==='sale').length} registros diarios · {imported.payload.entries.filter(e=>e.kind==='expense').length} gastos · {Object.keys(imported.payload.monthlySales).length} resúmenes mensuales.</p><p>{imported.payload.entries.filter(e=>e.sourceKey&&state.entries.some(old=>old.sourceKey===e.sourceKey)).length} filas ya existentes se omitirán. La reimportación no reemplaza ediciones ni restaura anulaciones.</p><ReportTable label="Vista previa de importación de movimientos"><table><thead><tr><th>Referencia / mes</th><th>Tipo</th><th>Importe</th></tr></thead><tbody>{imported.payload.entries.slice(0,12).map(e=><tr key={e.id}><td>{e.precision==='month'?e.date.slice(0,7):e.date} · {e.title}</td><td>{e.kind==='sale'?'Bruto diario':'Gasto mensual'}</td><td>{money(e.amountCents)}</td></tr>)}{Object.entries(imported.payload.monthlySales).map(([m,s])=><tr key={m}><td>{m}</td><td>Resumen {s.basis==='net'?'neto':'bruto'}</td><td>{money(s.amountCents)}</td></tr>)}</tbody></table></ReportTable>{imported.payload.entries.length>12&&<small>Vista de las primeras 12 filas. El total de filas de arriba corresponde al archivo completo.</small>}{imported.warnings.length>0&&<div className="warning-box"><ul>{imported.warnings.slice(0,20).map((w,i)=><li key={i}>{w}</li>)}</ul></div>}{imported.kind==='sales'&&<><p className="small-note">Las comisiones de estas filas se conservan según el archivo y no cambian los medios de pago activos.</p><label className="check-label"><input type="checkbox" checked={preferDaily} onChange={e=>setPreferDaily(e.target.checked)}/>Usar el registro diario en los meses coincidentes; conservar el resumen mensual solo como referencia.</label></>}<label className="check-label"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>Revisé el año, los importes, la interpretación de ingresos y las filas que se van a incorporar.</label><button className="button primary" disabled={busy||!confirmed} onClick={async()=>{if(await command({action:'import',payload:imported.payload,applyRates:false,preferDaily:imported.kind==='sales'&&preferDaily},'Importación guardada. Revisá las diferencias entre el diario y los resúmenes.')){setImported(null);setConfirmed(false);setView('summary');setMonth('all')}}}>Importar al registro privado <Icon name="check"/></button></div>}
    <details><summary>Restaurar un respaldo JSON del año</summary><p>Reemplaza el registro del año seleccionado. Descargá antes un respaldo actual. El stock físico no se restaura ni recalcula con este archivo: revisalo en Stock después de restaurar.</p><button className="text-link" onClick={()=>downloadFile(`dietetica-sur-gestion-${year}.json`,JSON.stringify(state,null,2))}>Descargar respaldo actual</button><label className="form-label">Seleccionar respaldo<input type="file" accept=".json" onChange={async e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;try{if(file.size>2500000)throw new Error('El respaldo debe pesar menos de 2,5 MB.');const data=JSON.parse(await file.text());if(data.year!==year)throw new Error('Elegí el año del respaldo en el panel.');setRestoreData(data);}catch(e){setError((e as Error).message);}}}/></label>{restoreData&&<div className="warning-box"><p>Vas a reemplazar {state.entries.length} movimientos por {restoreData.entries?.length||0} del respaldo de {year}.</p><button className="button outline" disabled={busy} onClick={async()=>{if(await command({action:'restore',data:restoreData},'Respaldo restaurado.'))setRestoreData(null)}}>Confirmar reemplazo del año</button><button className="text-link" onClick={()=>setRestoreData(null)}>Cancelar</button></div>}</details></section>}
    {view==='config'&&<section className="finance-config"><PaymentMethodsEditor key={`${year}-${state.version}`} year={year} settings={state.settings} busy={busy} onSave={async settings=>{await command({action:'settings',settings},'Medios de pago y comisiones guardados para ventas nuevas.');}}/><div className="budget-editor"><h3>Presupuesto mensual de gastos</h3><p>Es un objetivo para comparar con los gastos reales; no agrega movimientos.</p><form onSubmit={async e=>{e.preventDefault();try{const targetCents=amountCents(budgetAmount);if(await command({action:'budget',budget:{month:`${year}-${budgetMonth}`,category:budgetCategory,targetCents}},'Presupuesto mensual guardado.'))setBudgetAmount('');}catch(e){setError((e as Error).message)}}}><div className="settings-grid"><label className="form-label">Mes<select value={budgetMonth} onChange={e=>setBudgetMonth(e.target.value)}>{monthNames.map((m,i)=><option key={m} value={String(i+1).padStart(2,'0')}>{m}</option>)}</select></label><label className="form-label">Categoría<select value={budgetCategory} onChange={e=>setBudgetCategory(e.target.value)}>{expenseCategories.map(c=><option key={c}>{c}</option>)}</select></label><label className="form-label">Importe previsto ($)<input required inputMode="decimal" value={budgetAmount} onChange={e=>setBudgetAmount(e.target.value)}/></label></div><button className="button outline" disabled={busy}>Guardar presupuesto</button></form>{state.budgets.filter(b=>b.month===`${year}-${budgetMonth}`).map(b=><p className="budget-line" key={b.category}>{b.category}<strong>{money(b.targetCents)}</strong></p>)}</div></section>}
    {view==='config'&&<section className="finance-danger"><h3>Vaciar registros de gestión</h3><p>Permite limpiar el año seleccionado o todos los años. Se vacían ingresos, gastos, compras, fiados saldados, cierres de caja, resúmenes importados, presupuestos e historial de movimientos, y el saldo inicial vuelve a $0. El catálogo, las fotos, el stock físico y las comisiones se conservan.</p><button className="button danger" disabled={busy||!loaded} onClick={()=>{setResetScope('year');setResetConfirmation('');setResetOpen(true);setError('')}}>Vaciar registros…</button></section>}
    </>}
    </section>
    {resetOpen&&<div className="modal-overlay"><section className="confirm-modal finance-reset-modal" role="dialog" aria-modal="true" aria-labelledby="reset-title"><h2 id="reset-title">Vaciar la gestión</h2><form onSubmit={async e=>{e.preventDefault();if(resetConfirmation!==resetPhrase)return;if(await command({action:resetScope==='all'?'resetAll':'resetYear',confirmation:resetConfirmation},resetScope==='all'?'Se vació la gestión de todos los años. Catálogo, fotos y comisiones conservados.':`Se vació la gestión de ${year}. Los demás años se conservan.`)){setResetOpen(false);setResetConfirmation('');setImported(null);setConfirmed(false);setRestoreData(null);setFilter('');setShowVoided(false);setView('summary');}}}><fieldset className="reset-scope"><legend>¿Qué querés vaciar?</legend><label className="check-label"><input type="radio" name="resetScope" value="year" checked={resetScope==='year'} onChange={()=>{setResetScope('year');setResetConfirmation('')}}/>Solo el año {year}</label><label className="check-label"><input type="radio" name="resetScope" value="all" checked={resetScope==='all'} onChange={()=>{setResetScope('all');setResetConfirmation('')}}/>Todos los años de gestión</label></fieldset><p className="warning-box">{resetScope==='all'?'Se vacía el registro activo de todos los años.':'Se vacía todo el registro del año '+year+'.'} Incluye movimientos anulados, resúmenes importados, presupuestos e historial. El saldo inicial vuelve a $0. Se conservan el catálogo, las fotos y las comisiones.</p><button className="text-link reset-backup" type="button" disabled={busy} onClick={()=>downloadFile(`dietetica-sur-respaldo-antes-de-vaciar-${year}.json`,JSON.stringify(state,null,2))}>Descargar respaldo de {year}</button>{resetScope==='all'&&<p className="small-note">Ese respaldo incluye solo {year}. Si necesitás copias de otros años, exportalas antes del vaciado general.</p>}<label className="form-label">Para confirmar, escribí: <strong>{resetPhrase}</strong><input aria-label="Frase de confirmación de vaciado" autoComplete="off" spellCheck={false} value={resetConfirmation} onChange={e=>setResetConfirmation(e.target.value)}/></label>{error&&<div className="error-box" role="alert">{error}</div>}<div className="modal-actions"><button type="button" className="button outline" disabled={busy} onClick={()=>setResetOpen(false)}>Cancelar</button><button className="button danger" disabled={busy||resetConfirmation!==resetPhrase} type="submit">{busy?'Vaciando…':'Confirmar vaciado'}</button></div></form></section></div>}
    {editing&&!suspended&&!unknownCode&&(editing.kind==='sale'?<EditorFrame title={editing.createdAt?'Editar venta':'Registrar venta'} className="sale-register-dialog" step={saleStep} busy={busy} closeLabel="Cerrar movimiento" onClose={closeEditor} actions={<details className="sale-session-menu"><summary aria-label="Opciones de la venta"><span aria-hidden="true">···</span></summary><div className="sale-session-popover">{draftSnapshot&&<><label className="editor-field">Venta en curso<select aria-label="Venta en curso" disabled={busy} value={editing.id} onChange={e=>{resumeSale(e.target.value);e.currentTarget.closest('details')?.removeAttribute('open');}}>{!drafts.some(({draft})=>draft.entry.id===editing.id)&&<option value={editing.id}>Nueva venta</option>}{drafts.map(({draft})=><option key={draft.entry.id} value={draft.entry.id}>{draft.entry.customer||`Venta ${draft.entry.id.slice(0,6)}`}</option>)}</select></label><button type="button" className="button outline" disabled={busy} onClick={e=>{e.currentTarget.closest('details')?.removeAttribute('open');newSale();}}>+ Nueva venta</button></>}
<label className="editor-field">Modo de registro<select aria-label="Detalle de la venta" value={saleMode} onChange={e=>{setSaleMode(e.target.value);if(e.target.value==='amount'){setSaleStep('checkout');setPayments(effectivePayments);if(discountInput.type)setAmount(centsInput(pricing?.subtotalCents||0));}setEditing({...editing,items:e.target.value==='amount'?[]:editing.items,saleScope:e.target.value==='items'?'single':editing.saleScope})}}><option value="items">Con productos</option>{!couponDiscount&&<option value="amount">Solo importe (sin detalle de productos)</option>}</select></label>
<button type="button" className="button outline" disabled={busy} onClick={closeEditor}>{draftSnapshot?'Pausar venta':'Cerrar edición'}</button>{draftSnapshot&&<button type="button" className="editor-danger-link" disabled={busy} onClick={()=>cancelSale(editing.id)}>Cancelar venta</button>}</div></details>} tabs={<nav className="sale-workspace-steps" aria-label="Pasos de la venta"><button type="button" aria-current={saleStep==='products'?'step':undefined} onClick={()=>setSaleStep('products')}>Productos <span>{editing.items?.length||0}</span></button><button type="button" aria-current={saleStep==='checkout'?'step':undefined} onClick={goToCheckout}>Cobro</button></nav>} footer={<><div className="sale-checkout-total"><span>Total a cobrar</span><strong>{pricing?.totalCents==null?'—':money(pricing.totalCents)}</strong></div><button type="button" className="button primary sale-next-action" disabled={busy||saleMode==='items'&&!editing.items?.length} onClick={goToCheckout}>Ir al cobro <Icon name="arrow" size={18}/></button><button type="submit" form="finance-entry-form" className="button primary sale-save-action" disabled={busy||saleMode==='items'&&!editing.items?.length}>{busy?'Guardando…':editing.createdAt?'Guardar cambios':'Confirmar venta'}<Icon name="check" size={18}/></button></>}>
<form id="finance-entry-form" onSubmit={saveEntry} onInvalidCapture={event=>{if((event.target as HTMLElement).closest('.sale-entry-products'))setSaleStep('products');else if((event.target as HTMLElement).closest('.sale-entry-checkout'))setSaleStep('checkout');}}><fieldset className="finance-entry-fields" disabled={busy}>{remoteEntry&&<div className="warning-box"><h3>La venta tiene otra versión guardada</h3><p>Revisá ambos detalles antes de elegir. No se registró otro cobro.</p><div className="sale-conflict-comparison"><div><strong>Tu edición</strong><p>{editing.title}</p>{editing.items?.map(item=><p key={optionKey(item.productId,item.variantId)}>{item.name} · {soldQuantity(item)} · {money(item.totalCents)}</p>)}</div><div><strong>Versión guardada</strong><p>{remoteEntry.title} · {money(remoteEntry.amountCents)}</p>{remoteEntry.items?.map(item=><p key={optionKey(item.productId,item.variantId)}>{item.name} · {soldQuantity(item)} · {money(item.totalCents)}</p>)}</div></div><div className="modal-actions"><button type="button" className="button outline" onClick={()=>edit(remoteEntry)}>Usar la versión guardada</button><button type="button" className="button outline" onClick={()=>{entryBase.current=remoteEntry;setRemoteEntry(null);setError('');operation.current={id:'',payload:''};}}>Conservar mi edición tras revisar</button></div></div>}{priceUpdate&&<div className="warning-box"><p>Los productos y cantidades se conservan. Al actualizar, revisá también la división del pago si combinaste medios.</p><button type="button" className="button outline" onClick={()=>{changeItems(priceUpdate);setPriceUpdate(null);setError('');}}>Usar precios actuales y revisar</button></div>}{draftError&&<div className="error-box" role="alert">{draftError}<button type="button" className="text-link" onClick={()=>downloadFile(`venta-en-curso-${editing.id}.json`,JSON.stringify(snapshotRef.current,null,2))}>Descargar progreso</button></div>}{error&&<div className="error-box" role="alert">{error}</div>}<div className="sale-register-grid"><div className="sale-entry-products">{saleMode==='items'&&<SaleItemsEditor key={editing.id} hideTotal allowStockShortfall newestFirst={!editing.createdAt&&!editing.source} recentKeys={recentItemKeys} onAdded={markAdded} onScanCode={scanCode} products={catalog.products} items={editing.items||[]} historicalItems={state.entries.find(e=>e.id===editing.id)?.items||[]} onChange={changeItems}/>}{saleMode==='amount'&&<p className="small-note">Este registro se incluye en ingresos, pero no en el ranking de productos vendidos.</p>}</div><aside className="sale-entry-checkout" aria-label="Cobro y registro de la venta">
  <div className="sale-checkout-heading"><h3>Cobro de la venta</h3></div>{editing.credit&&<p className="warning-box">Este borrador proviene de un fiado de la versión anterior. Conservá el detalle y cargalo desde Fiados; no se guardará como venta cobrada.</p>}
  {editing.saleScope!=='daily'&&!couponDiscount&&<div className="sale-discount-fields">
    <label className="form-label">Descuento<select value={discountInput.type} onChange={e=>changeDiscountType(e.target.value as DiscountInput['type'])}>
      <option value="">Sin descuento</option><option value="fixed">Monto fijo</option><option value="percent">Porcentaje</option>
    </select></label>
    {discountInput.type&&<>
      {saleMode==='amount'&&<label className="form-label">Subtotal de la venta ($)<input required inputMode="decimal" placeholder="0,00" value={amount} onChange={e=>setAmount(e.target.value)}/></label>}
      <label className="form-label">{discountInput.type==='fixed'?'Monto del descuento ($)':'Porcentaje de descuento (%)'}
        <input required inputMode="decimal" placeholder={discountInput.type==='fixed'?'0,00':'Ej. 10'} value={discountInput.value} onChange={e=>setDiscountInput({...discountInput,value:e.target.value})}/>
      </label>
    </>}
  </div>}
  <dl className="sale-charge-summary" aria-live="polite">
    <div><dt>Subtotal</dt><dd>{money(pricing?.subtotalCents||0)}</dd></div>
    {pricing?.discount&&<div><dt>{discountLine(pricing.discount).name}</dt><dd>−{money(pricing.discount.amountCents)}</dd></div>}
    <div className="sale-charge-total"><dt>Total a cobrar</dt><dd>{pricing?.totalCents==null?'—':money(pricing.totalCents)}</dd></div>
  </dl>
  {editing.saleScope!=='daily'&&paymentKeys.includes('cash')&&(pricing?.totalCents??0)>0&&<CashChangeCalculator key={editing.id} due={effectivePayments.cash||''} received={cashReceived} open={cashCalculatorOpen} split={combine} onReceived={setCashReceived} onOpen={setCashCalculatorOpen}/>}
  {pricing?.error&&<p className="field-error" role="status">{pricing.error}</p>}
  <>
  <label className="form-label">Medio de pago<select aria-label="Medio de pago principal" value={primaryMethod} onChange={e=>choosePayment(e.target.value)} required={!pricing?.discount||pricing.totalCents!==0}>
    <option value="">Elegí cómo se abona</option>{availableMethods.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
  </select></label>
  {primaryMethod&&<>
    <label className="editor-check sale-combine-switch"><input type="checkbox" checked={combine} onChange={e=>splitPayment(e.target.checked)}/>Combinar con otro medio de pago</label>
    {combine&&<label className="form-label">Agregar medio de pago<select aria-label="Agregar otro medio de pago" value="" onChange={e=>{
      const id=e.target.value;
      if(id){setSelectedMethods(keys=>[...keys,id]);setPayments(values=>({...values,[id]:''}));}
    }}><option value="">Elegí otro medio</option>{availableMethods.filter(m=>!selectedMethods.includes(m.id)).map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
    {(combine||!automaticAmount)&&<div className="sale-selected-payments">{paymentKeys.map(k=><label className="form-label" key={k}>{methodName(k)} ($)
      <input inputMode="decimal" aria-label={`Importe en ${methodName(k)}`} placeholder="0,00" value={payments[k]||''} onChange={e=>setPayments({...payments,[k]:e.target.value})}/>
      {k!==primaryMethod&&<button type="button" className="text-link" onClick={()=>{
        if(k==='cash'){setCashReceived('');setCashCalculatorOpen(false);}
        setSelectedMethods(keys=>keys.filter(id=>id!==k));
        setPayments(values=>Object.fromEntries(Object.entries(values).filter(([id])=>id!==k)));
      }}>Quitar medio</button>}
    </label>)}</div>}
    {combine&&automaticAmount&&pricing?.totalCents!=null&&<p className="small-note" role="status">{(()=>{
      try{
        const remaining=pricing.totalCents-totalPayments(payments);
        return remaining>0?`Falta asignar ${money(remaining)}`:remaining<0?`Los cobros exceden el total en ${money(-remaining)}`:'Total repartido entre los medios elegidos.';
      }catch{return 'Revisá los importes ingresados.';}
    })()}</p>}
  </>}
  {preview?<div className="sale-preview"><span>Comisiones <strong>{money(preview.feeCents)}</strong></span><span>Neto a recibir <strong>{money(preview.netCents)}</strong></span></div>
    :!pricing?.error&&<p className="small-note">{primaryMethod?previewError:'Elegí el medio de pago para ver las comisiones.'}</p>}
  </>
  {entryMetadata}{entryActions}
  {editing.saleScope!=='daily'&&<label className="editor-check sale-receipt-option"><input type="checkbox" checked={receiptAfterSave} onChange={e=>setReceiptAfterSave(e.target.checked)}/>Ver comprobante al guardar</label>}
</aside></div></fieldset></form>
</EditorFrame>:<div className="modal-overlay"><section className="product-editor finance-editor" role="dialog" aria-modal="true" aria-labelledby="finance-edit-title"><div className="drawer-head"><h2 id="finance-edit-title">{editing.kind==='expense'?'Registrar gasto':'Registrar otro ingreso'}</h2><button type="button" className="icon-button" aria-label="Cerrar movimiento" disabled={busy} onClick={closeEditor}><Icon name="close"/></button></div>
<form id="finance-entry-form" onSubmit={saveEntry} onInvalidCapture={event=>{if((event.target as HTMLElement).closest('.sale-entry-products'))setSaleStep('products');}}><fieldset className="finance-entry-fields" disabled={busy}>{remoteEntry&&<div className="warning-box"><h3>La venta tiene otra versión guardada</h3><p>Revisá ambos detalles antes de elegir. No se registró otro cobro.</p><div className="sale-conflict-comparison"><div><strong>Tu edición</strong><p>{editing.title}</p>{editing.items?.map(item=><p key={optionKey(item.productId,item.variantId)}>{item.name} · {soldQuantity(item)} · {money(item.totalCents)}</p>)}</div><div><strong>Versión guardada</strong><p>{remoteEntry.title} · {money(remoteEntry.amountCents)}</p>{remoteEntry.items?.map(item=><p key={optionKey(item.productId,item.variantId)}>{item.name} · {soldQuantity(item)} · {money(item.totalCents)}</p>)}</div></div><div className="modal-actions"><button type="button" className="button outline" onClick={()=>edit(remoteEntry)}>Usar la versión guardada</button><button type="button" className="button outline" onClick={()=>{entryBase.current=remoteEntry;setRemoteEntry(null);setError('');operation.current={id:'',payload:''};}}>Conservar mi edición tras revisar</button></div></div>}{priceUpdate&&<div className="warning-box"><p>Los productos y cantidades se conservan. Al actualizar, revisá también la división del pago si combinaste medios.</p><button type="button" className="button outline" onClick={()=>{changeItems(priceUpdate);setPriceUpdate(null);setError('');}}>Usar precios actuales y revisar</button></div>}{draftError&&<div className="error-box" role="alert">{draftError}<button type="button" className="text-link" onClick={()=>downloadFile(`venta-en-curso-${editing.id}.json`,JSON.stringify(snapshotRef.current,null,2))}>Descargar progreso</button></div>}{error&&<div className="error-box" role="alert">{error}</div>}{entryMetadata}<><label className="form-label">Importe ($)<input required inputMode="decimal" placeholder="0,00" value={amount} onChange={e=>setAmount(e.target.value)}/></label></><label className="form-label">Medio del movimiento<select value={editing.paymentMethod||''} required={state.settings.cashEnabled===true} onChange={e=>setEditing({...editing,paymentMethod:e.target.value})}><option value="">Sin especificar</option>{activeMethods.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>{entryActions}</fieldset></form>
</section></div>)}
    {summaryEditing&&<div className="modal-overlay"><section className="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="summary-title"><h2 id="summary-title">Corregir resumen histórico</h2><p>{summaryEditing.month}. El importe se usará en los totales únicamente si ese mes tiene seleccionada la fuente Resumen histórico.</p><form onSubmit={async e=>{e.preventDefault();try{if(await command({action:'summary',summary:{month:summaryEditing.month,amountCents:amountCents(summaryEditing.value),basis:summaryEditing.basis}},'Resumen histórico corregido.'))setSummaryEditing(null);}catch(e){setError((e as Error).message)}}}>{error&&<div className="error-box" role="alert">{error}</div>}<label className="form-label">Importe mensual ($)<input required inputMode="decimal" value={summaryEditing.value} onChange={e=>setSummaryEditing({...summaryEditing,value:e.target.value})}/></label><label className="form-label">Interpretación<select value={summaryEditing.basis} onChange={e=>setSummaryEditing({...summaryEditing,basis:e.target.value})}><option value="net">Neto recibido</option><option value="gross">Bruto, comisiones pendientes</option></select></label><div className="modal-actions"><button type="button" className="button outline" disabled={busy} onClick={()=>setSummaryEditing(null)}>Cancelar</button><button className="button primary" disabled={busy}>Guardar corrección</button></div></form></section></div>}
    {billingPrompt&&<FiscalSaleDialog afterSale entry={billingPrompt.entry} year={Number(billingPrompt.entry.date.slice(0,4))} generation={state.generation||'legacy'}
      onClose={()=>{void queueAutomaticTicket(billingPrompt.entry,state.generation||'legacy').then(message=>{if(message)setNotice(message);}).catch(e=>setError(e.message));setBillingPrompt(null);void load();}}
      onDecline={()=>{
        void queueAutomaticTicket(billingPrompt.entry,state.generation||'legacy').then(message=>{if(message)setNotice(message);}).catch(e=>setError(e.message));
        if(billingPrompt.showReceipt||printer.settings.enabled&&printer.settings.askAfterSale)setReceipt(billingPrompt.entry);
        setBillingPrompt(null);
      }}/>}
    {fiscalEntry&&<FiscalSaleDialog entry={fiscalEntry} year={Number(fiscalEntry.date.slice(0,4))} generation={state.generation||'legacy'} onClose={()=>{setFiscalEntry(null);void load();}}/>}
    {receipt&&<ReceiptDialog afterSale entry={receipt} settings={catalog.settings} onClose={()=>setReceipt(null)}/>}
    {pending&&<div className="modal-overlay"><section className="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="void-title"><h2 id="void-title">{pending.restore?'¿Restaurar movimiento?':'¿Anular movimiento?'}</h2><p>{pending.restore?'Volverá a incluirse en los totales y se descontará nuevamente el stock que corresponda.':'Se conservará el historial, dejará de incluirse en los totales y se devolverá el stock que haya descontado. Podés restaurarlo después.'}</p><div className="modal-actions"><button className="button outline" disabled={busy} onClick={()=>setPending(null)}>Cancelar</button><button className="button primary" disabled={busy} onClick={async()=>{if(await command({action:pending.restore?'restoreEntry':'voidEntry',id:pending.id},pending.restore?'Movimiento restaurado.':'Movimiento anulado.'))setPending(null)}}>{pending.restore?'Restaurar':'Anular movimiento'}</button></div></section></div>}
  </>;
}
