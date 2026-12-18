'use client';
import PanelAppearance,{usePanelAppearance} from './PanelAppearance';
import FiscalHistory from './FiscalHistory';
import ProductCatalog from './ProductCatalog';
import {productEditScope} from '../lib/product-saves.mjs';
import {stableJSON} from '../lib/concurrent-edits.mjs';
import DateRangeFilter from './DateRangeFilter';
import {csvCell} from '../lib/csv.mjs';
import {rangeParams} from '../lib/date-ranges.mjs';
import {preferredProductCategory,rememberProductCategory} from '../lib/product-category.mjs';
import {catalogProductCount} from '../lib/catalog.mjs';
import {allowedSections} from '../lib/permissions.mjs';
import PromotionsPanel from './PromotionsPanel';
import GroupPrices from './GroupPrices';
import TeamPanel from './TeamPanel';
import DrawerPanel from './DrawerPanel';
import CatalogImport from './CatalogImport';
import WorkspaceReport from './WorkspaceReport';
import CommerceHome from './CommerceHome';
import WorkspaceNavigation from './WorkspaceNavigation';
import WorkspaceSearch from './WorkspaceSearch';
import WorkspaceNotifications from './WorkspaceNotifications';
import WorkspacePreferences from './WorkspacePreferences';
import WorkspaceOverlay from './WorkspaceOverlay';
import useWorkspacePreferences from './useWorkspacePreferences';
import useWorkspaceAlerts from './useWorkspaceAlerts';
import {availableSections,commerceGroups,commerceSections,defaultShortcuts,isHospitality,type WorkspaceDestination} from '../lib/workspace-navigation';
import ContextHelp from './ContextHelp';
import PurchasesPanel from './PurchasesPanel';
import {mergeShopChanges} from '../lib/concurrent-edits.mjs';
import useSaleDrafts from './useSaleDrafts';
import SessionSettings from './SessionSettings';
import StoreConflictReview from './StoreConflictReview';
import FinancePanel from './FinancePanel';
import CostsPanel from './CostsPanel';
import HospitalityPanel from './HospitalityPanel';
import BusinessSettings from './BusinessSettings';
import ServicePreferencesPanel from './ServicePreferences';
import ServicesHome from './ServicesHome';
import ServiceCatalog from './ServiceCatalog';
import ServiceAgenda from './ServiceAgenda';
import ServiceInquiries from './ServiceInquiries';
import ServiceClosure,{type ServiceClosureTarget} from './ServiceClosure';
import ServiceCRM from './ServiceCRM';
import ServiceInventory from './ServiceInventory';
import ServiceTeamOperations from './ServiceTeamOperations';
import ServiceDay from './ServiceDay';
import {AccountsPanel} from './AccountsAndDeliveries';
import ServiceNoticeSettings from './ServiceNoticeSettings';
import FiscalCustomerDirectory from './FiscalCustomerDirectory';
import QuotePanel from './QuotePanel';
import type {ServiceCase} from '../lib/service-types';
import QrSettings from './QrSettings';
import Onboarding from './Onboarding';
import PanelTour from './PanelTour';
import CustomDomainSettings from './CustomDomainSettings';
import GoogleSettings from './GoogleSettings';
import MailPreferences from './MailPreferences';
import {useCallback,useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import type {Product,Sale,SaleDraft,SessionData,Shop} from '../lib/types';
import {available,demoShop,expiryProducts,money,normalize,themes,today} from '../lib/shop.mjs';
import {api,ApiError} from '../lib/client';
import Brand from './Brand';
import Icon from './Icon';
import DevicePreview from './DevicePreview';
import {socialNetworks} from '../lib/socials.mjs';
import ProductFamilyEditor from './ProductFamilyEditor';
import CommerceSettings from './CommerceSettings';
import DirectorySettings from './DirectorySettings';
import OrdersPanel from './OrdersPanel';
import {paymentMethods} from '../lib/order-settings.mjs';
import SaleEditor from './SaleEditor';
import {isEditableKeyTarget,useBarcodeReader} from './useBarcodeReader';
import Receipt from './Receipt';
import PrinterSettings from './PrinterSettings';
import {checkBarcode,findBarcode} from '../lib/barcodes.mjs';
import CategoryManager from './CategoryManager';
import HelpCenter from './HelpCenter';
import BillingPanel from './BillingPanel';
import FiscalSettings from './FiscalSettings';
import FiscalSaleDialog from './FiscalSaleDialog';
import AccountRequests from './AccountRequests';
const sections=commerceSections.map(({id,label,icon})=>[id,label,icon]);
function fresh(category:string):Product{return{barcode:'',id:crypto.randomUUID(),name:'',description:'',category,image:'',priceCents:100,basis:'unit',baseGrams:100,stock:null,active:true,visible:true,vatId:null,lotTracking:false,lots:[]};}
function CatalogScanner({onScan}:{onScan:(code:string)=>void}){const [code,setCode]=useState('');return <details className="catalog-scanner"><summary>Ingresar código de barras</summary><fieldset className="barcode-scan"><legend>Buscar o crear por código</legend><label>Leer código en el catálogo<input aria-label="Leer código en el catálogo" autoComplete="off" spellCheck={false} maxLength={64} value={code} onChange={e=>setCode(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();onScan(e.currentTarget.value);setCode('');}}}/></label><button type="button" className="btn secondary" onClick={()=>{onScan(code);setCode('');}}>Buscar código</button><small>Enfocá este campo y escaneá con Enter, o escribí el código. Si no existe, se abre el alta para completar sus datos.</small></fieldset></details>;}
export default function Panel(){
 const appearance=usePanelAppearance();
 const [validationIssue,setValidationIssue]=useState<any>(null),[auth,setAuth]=useState<(SessionData&{publicUrl?:string;role?:'owner'|'cashier'|'waiter'})|null>(null),[shop,setShop]=useState<Shop|null>(null),[sales,setSales]=useState<Sale[]>([]),[section,setSection]=useState('home'),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[dirty,setDirty]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[devLink,setDevLink]=useState('');
 const [query,setQuery]=useState(''),[category,setCategory]=useState(''),[stockFilter,setStockFilter]=useState('tracked'),[editing,setEditing]=useState<Product|null>(null),[stockFocus,setStockFocus]=useState(false),[saleOpen,setSaleOpen]=useState(false),[receipt,setReceipt]=useState<Sale|null>(null),[mobilePreview,setMobilePreview]=useState(false),[saleFilter,setSaleFilter]=useState('all'),[salesRange,setSalesRange]=useState({period:'all',date:today(),start:today().slice(0,7)+'-01',end:today()}),[salesSummary,setSalesSummary]=useState({todayCents:0,totalCents:0,count:0}),[historyBusy,setHistoryBusy]=useState(false),[fiscalSale,setFiscalSale]=useState<Sale|null>(null),[fiscalDocumentId,setFiscalDocumentId]=useState(''),[saleDraft,setSaleDraft]=useState<SaleDraft|null>(null),[resumeSale,setResumeSale]=useState(false),[scanOnOpen,setScanOnOpen]=useState(''),[printAfterSale,setPrintAfterSale]=useState(false);
 const scope=auth?auth.user.id+':'+auth.store.id:'';
 const {drafts,draftError,saveDraft,createDraft,openDraft,removeDraft,releaseDraft}=useSaleDrafts(scope);
 const {preferences,save:savePreferences,warning:preferencesWarning}=useWorkspacePreferences(scope);
 const [workspaceTool,setWorkspaceTool]=useState(''),[workspaceRefresh,setWorkspaceRefresh]=useState(0);
 const [orderFocus,setOrderFocus]=useState<{query:string;status:string;key:number}|null>(null);
 const [fiscalFocus,setFiscalFocus]=useState<{query:string;status:string;key:number}|null>(null);
 const alerts=useWorkspaceAlerts(scope,workspaceRefresh,preferences.mutedAlerts);
 const closeWorkspaceTool=useCallback(()=>setWorkspaceTool(''),[]);

 const [conflict,setConflict]=useState<{base:Shop;local:Shop;current:any}|null>(null);
 const [salesQuery,setSalesQuery]=useState('');
 const salesParams=useRef(''),salesGeneration=useRef(0);
 const openingSale=useRef(false),shopRef=useRef(shop);shopRef.current=shop;
 const rememberSale=useCallback((draft:SaleDraft)=>{setSaleDraft(draft);return saveDraft(draft);},[saveDraft]);
 const [closure,setClosure]=useState<ServiceClosureTarget|null>(null),[closureRefresh,setClosureRefresh]=useState(0);
 const [inquiryOrigin,setInquiryOrigin]=useState<ServiceCase|null>(null);
 const [inquiryFocus,setInquiryFocus]=useState('');
 const [inquiryQuote,setInquiryQuote]=useState('');
 const [agendaFocus,setAgendaFocus]=useState<{id?:string;date?:string;key:number}>();
 const [caseQuote,setCaseQuote]=useState<ServiceCase|null>(null);
 const [showOnboarding,setShowOnboarding]=useState(false),[showTour,setShowTour]=useState(false);
 useEffect(()=>{if(auth?.access?.writable===false){setSection(previous=>availableSections(auth.role,auth.store.data.businessType,false,auth.business).some(item=>item.id===previous)?previous:auth.role&&auth.role!=='owner'?'account':'billing');setSaleOpen(false);if(saleDraft)releaseDraft(saleDraft.requestId);} },[auth?.access?.writable]);
 useEffect(()=>{const allowed=allowedSections(auth?.role);if(auth?.access?.writable===false&&auth.role&&auth.role!=='owner'&&!['account','help'].includes(section)){setSection('account');return;}if(allowed&&!allowed.includes(section))setSection('home');},[auth?.role,auth?.access?.writable,section]);
 useEffect(()=>{let checking=false;
  const refresh=()=>{
   if(document.hidden||checking)return;
   checking=true;
   void api('auth/context?scope=status').then(data=>setAuth(old=>old?{...old,access:data.access,fiscal:data.fiscal,user:data.user,role:data.role}:old))
    .catch(e=>{if(e instanceof ApiError&&[401,403].includes(e.status))setError('Tu sesión ya no está activa. Abrí el ingreso en otra pestaña para recuperar el acceso sin cerrar tu trabajo.');})
    .finally(()=>{checking=false;});
  };const timer=setInterval(refresh,60000);window.addEventListener('focus',refresh);window.addEventListener('deltha-access-expired',refresh);return()=>{clearInterval(timer);window.removeEventListener('focus',refresh);window.removeEventListener('deltha-access-expired',refresh);};},[]);
 useEffect(()=>{
  if(auth&&section==='tables'&&!isHospitality(auth.store.data.businessType)){setSection('home');return;}
  if(auth&&auth.access?.writable!==false&&!availableSections(auth.role,auth.store.data.businessType,true,auth.business).some(item=>item.id===section))
   setSection('home');
 },[section,auth?.role,auth?.store.data.businessType,auth?.business,auth?.access?.writable]);
 const [readerEnabled]=useState(true),[pendingScans,setPendingScans]=useState<{id:string;code:string}[]>([]);
 const edits=useRef(0),hasDraft=useRef(false),loadingId=useRef(0),saving=useRef(false);
 const [nextSales,setNextSales]=useState<string|null>(null),[historyCount,setHistoryCount]=useState(0),[moreBusy,setMoreBusy]=useState(false);
 async function load(discard=false){
  const id=++loadingId.current,version=edits.current;
  setLoading(true);setError('');
  try{
   const data=await api('auth/me');
   if(data.user.passwordChangeRequired){location.assign('/cambiar-contrasena');return;}
   if(id!==loadingId.current)return;
   if(!data.store){location.assign('/bienvenida');return;}
   const canApply=edits.current===version&&(!hasDraft.current||discard);
   if(canApply){
    setAuth(data);setShop(data.store.data);
    hasDraft.current=false;setDirty(false);
   }else{
    setAuth(old=>old?{...data,store:old.store}:data);
    setNotice('Conservamos tus cambios sin guardar. Si otra venta modificó el catálogo, te avisaremos al guardarlos.');
   }
   setWorkspaceRefresh(value=>value+1);
  }catch(e){
   if(id!==loadingId.current)return;
   if(e instanceof ApiError&&e.status===401){location.assign('/ingresar');return;}
   setError((e as Error).message);
  }finally{if(id===loadingId.current)setLoading(false);}
 }

 async function moreSales(){if(moreBusy||!nextSales)return;const id=loadingId.current,historyVersion=salesGeneration.current;setMoreBusy(true);setError('');try{const records=await api('sales?'+(salesParams.current?salesParams.current+'&':'')+'cursor='+encodeURIComponent(nextSales));if(id!==loadingId.current||historyVersion!==salesGeneration.current)return;setSales(old=>[...old,...records.sales.filter((s:Sale)=>!old.some(p=>p.id===s.id))]);setNextSales(records.nextCursor||null);setHistoryCount(records.totalRecords??historyCount);}catch(e){setError((e as Error).message);}finally{setMoreBusy(false);}}

 async function fetchSalesHistory(params:URLSearchParams,period=saleFilter){const v=++salesGeneration.current;setHistoryBusy(true);setError('');salesParams.current=params.toString();try{const result=await api('sales?'+params);if(v!==salesGeneration.current)return;setSaleFilter(period);setSales(result.sales);setNextSales(result.nextCursor||null);setHistoryCount(result.totalRecords??result.sales.length);setSalesSummary(result.summary);}catch(e){if(v===salesGeneration.current)setError((e as Error).message);}finally{if(v===salesGeneration.current)setHistoryBusy(false);}}
 async function applySalesDates(){const params=new URLSearchParams(rangeParams(salesRange) as Record<string,string>);if(salesQuery.trim())params.set('q',salesQuery.trim());await fetchSalesHistory(params,salesRange.period);}
 useEffect(()=>{
  if(section!=='sales'||!scope||auth?.access?.writable===false||auth?.role==='waiter')return;
  const params=new URLSearchParams(salesParams.current);
  if(salesQuery.trim())params.set('q',salesQuery.trim());else params.delete('q');
  salesGeneration.current++;setHistoryBusy(true);
  const timer=setTimeout(()=>void fetchSalesHistory(params),salesQuery.trim()?250:0);
  return()=>clearTimeout(timer);
 },[salesQuery,section,scope,workspaceRefresh,auth?.access?.writable,auth?.role]);
 useEffect(()=>{
  function shortcut(event:KeyboardEvent){
   if(event.key.toLowerCase()!=='k'||!(event.ctrlKey||event.metaKey)||event.altKey||event.shiftKey||event.repeat)return;
   if(!scope||isEditableKeyTarget(event.target)||document.querySelector('[role="dialog"]'))return;
   event.preventDefault();setWorkspaceTool('search');
  }
  window.addEventListener('keydown',shortcut);return()=>window.removeEventListener('keydown',shortcut);
 },[scope]);
 useEffect(()=>{
  if(!auth||auth.role&&auth.role!=='owner'||auth.access?.writable===false||auth.store.data.onboardingCompleted!==false)return;
  try{if(!localStorage.getItem('deltha-onboarding-paused:'+scope))setShowOnboarding(true);}catch{setShowOnboarding(true);}
 },[scope,auth?.store.data.onboardingCompleted,auth?.role,auth?.access?.writable]);


 useEffect(()=>{const params=new URLSearchParams(location.search),next=params.get('seccion');const inquiry=params.get('consulta');if(inquiry&&/^[a-f0-9-]{36}$/i.test(inquiry))setInquiryFocus(inquiry);const quote=params.get('presupuesto');if(quote&&/^[a-f0-9-]{36}$/i.test(quote))setInquiryQuote(quote);if(next==='agenda')setAgendaFocus({id:params.get('turno')||undefined,date:params.get('fecha')||undefined,key:Date.now()});if(next&&sections.some(s=>s[0]===next))setSection(next);void load();if(sessionStorage.getItem('deltha-mail-pending')){setError('Tu tienda se creó, pero no se pudo enviar la confirmación. Tocá Reenviar correo para volver a intentarlo.');sessionStorage.removeItem('deltha-mail-pending');}const link=sessionStorage.getItem('deltha-dev-link');if(link){setDevLink(link);sessionStorage.removeItem('deltha-dev-link');}},[]);
 useEffect(()=>{const prevent=(e:BeforeUnloadEvent)=>{if(dirty||!!draftError){e.preventDefault();}};window.addEventListener('beforeunload',prevent);return()=>window.removeEventListener('beforeunload',prevent);},[dirty,draftError]);
 useBarcodeReader({automatic:readerEnabled,enabled:!!shop&&!!auth&&auth.business?.retail!==false&&auth.role!=='waiter'&&auth.access?.writable!==false&&!workspaceTool&&!showOnboarding&&!busy&&!loading&&!editing&&!resumeSale&&!fiscalSale&&!receipt,onScan:code=>{setPendingScans(old=>old.length<100?[...old,{id:crypto.randomUUID(),code}]:old);if(dirty)setNotice('Guardá tus cambios del catálogo para iniciar la venta con las lecturas pendientes.');},onOpen:()=>{if(saleOpen){window.dispatchEvent(new Event('deltha:focus-scanner'));return;}setSection('sales');void startSale().then(()=>setTimeout(()=>window.dispatchEvent(new Event('deltha:focus-scanner')),100));}});
 useEffect(()=>{if(!pendingScans.length||workspaceTool||showOnboarding||dirty||busy||saleOpen||editing||resumeSale||fiscalSale||receipt||loading)return;setSection('sales');void startSale();},[pendingScans.length,workspaceTool,showOnboarding,dirty,busy,saleOpen,editing,resumeSale,fiscalSale,receipt,loading]);
 async function logout(){if(dirty&&!confirm('Tenés cambios sin guardar. ¿Salir y descartarlos?'))return;setBusy(true);try{await api('auth/logout',{method:'POST',body:'{}'});location.assign('/ingresar');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 function change(next:Shop){setValidationIssue(null);edits.current++;hasDraft.current=true;setShop(next);setDirty(true);setNotice('');}
 function navigate(next:string){if(allowedSections(auth?.role)?.includes(next)===false){setError('Esta sección está a cargo del titular.');return;}setValidationIssue(null);if(auth?.access?.writable===false&&!availableSections(auth.role,shop?.businessType,false,auth.business).some(item=>item.id===next)){setSection(auth.role&&auth.role!=='owner'?'account':'billing');setNotice('El titular debe renovar el plan para volver a operar. Tus datos y tus ventas en curso se conservan.');return;}if(auth&&!availableSections(auth.role,shop?.businessType,true,auth.business).some(item=>item.id===next)){setNotice('Esta sección no está activa para tu negocio.');return;}
  if(next!==section&&['products','stock'].includes(next)){setQuery('');setCategory('');}
  if(next==='orders')setOrderFocus(null);
  if(next==='fiscal')setFiscalFocus(null);
  if(next!=='quotes')setCaseQuote(null);
  setSection(next);setError('');window.scrollTo({top:0,behavior:'instant'});
 }
 async function save(){if(!auth||!shop||saving.current)return;saving.current=true;const version=edits.current;setBusy(true);setError('');try{const result=await api('store',{method:'PUT',body:JSON.stringify({revision:auth.store.revision,baseData:auth.store.data,baseToken:auth.store.baseToken,data:shop})});setAuth(old=>old?{...old,store:result.store}:{...auth,store:result.store});if(edits.current===version){edits.current++;setShop(result.store.data);hasDraft.current=false;setDirty(false);setNotice(result.store.data.published?'Cambios guardados. Tu tienda está publicada.':'Cambios guardados en tu tienda.');}else{const local=shopRef.current||shop,resulting=mergeShopChanges(shop,local,result.store.data);if(resulting.conflicts.length)setConflict({base:shop,local,current:result.store});else setShop(resulting.data);setNotice('Lo que enviaste quedó guardado. Conservamos también tus cambios nuevos para que puedas guardarlos.');}}catch(e){if(e instanceof ApiError&&e.details?.code==='STORE_CONFLICT')setConflict({base:auth.store.data,local:shop,current:e.details.currentStore});setValidationIssue(e instanceof ApiError?e.details:null);setError((e as Error).message);requestAnimationFrame(()=>document.getElementById('panel-error')?.focus());}finally{saving.current=false;setBusy(false);}}
 function openFiscal(sale:Sale){if(hasDraft.current){setError('Guardá los cambios del catálogo antes de abrir la facturación de una venta. Así conservamos tus precios y cantidades.');requestAnimationFrame(()=>document.getElementById('panel-error')?.focus());return;}setPrintAfterSale(false);setFiscalDocumentId('');setFiscalSale(sale);}

 function pauseSale(){if(saleDraft&&!saveDraft(saleDraft))return false;if(saleDraft)releaseDraft(saleDraft.requestId);setSaleOpen(false);setSaleDraft(null);setScanOnOpen('');setPendingScans([]);return true;}
 async function startSale(){if(openingSale.current)return;if(auth?.access?.writable===false){setSection('billing');return;}if(dirty){setError('Guardá los cambios del catálogo antes de registrar una venta para usar sus precios y existencias actuales.');requestAnimationFrame(()=>document.getElementById('panel-error')?.focus());return;}if(saleOpen&&!pauseSale())return;openingSale.current=true;try{const draft=await createDraft();if(!draft)return;setSaleDraft(draft);setScanOnOpen('');setSaleOpen(true);setError('');void load();}finally{openingSale.current=false;}}
 async function continueSale(id:string){if(dirty){setError('Guardá los cambios del catálogo para retomar una venta.');return;}const draft=await openDraft(id);if(!draft)return;setSaleDraft(draft);setSaleOpen(true);setError('');void load();}
 function cancelDraft(){if(!saleDraft||saleDraft.submission||!confirm('¿Cancelar esta venta en curso y borrar su progreso?'))return;if(!removeDraft(saleDraft.requestId))return;setSaleOpen(false);setSaleDraft(null);setScanOnOpen('');setPendingScans([]);}
 async function applyProducts(added:Product[]){if(!shop||!auth||saving.current)return;const base=auth.store.data,ids=added.map(p=>p.id),products=[...shop.products.map(p=>added.find(x=>x.id===p.id)||p),...added.filter(p=>!shop.products.some(x=>x.id===p.id))];for(const p of added)checkBarcode(p,products);const next={...shop,products},code=editing?.barcode,matched=added.find(p=>p.barcode===code)||added[0];if(resumeSale&&!matched?.barcode)throw Error('Conservá el código leído en una opción para añadirla a la venta.');saving.current=true;setBusy(true);edits.current++;try{const result=await api('store',{method:'PUT',body:JSON.stringify({scope:'products',productIds:ids,revision:auth.store.revision,baseData:base,baseToken:auth.store.baseToken,data:next})});const savedBase=productEditScope(base,result.store.data,ids),pending=productEditScope(next,result.store.data,ids),remaining=mergeShopChanges(savedBase,pending,result.store.data);setAuth(old=>old?{...old,store:result.store}:old);if(remaining.conflicts.length){setConflict({base:savedBase,local:pending,current:result.store});setShop(pending);hasDraft.current=true;setDirty(true);}else{setShop(remaining.data);const changed=stableJSON(remaining.data)!==stableJSON(result.store.data);hasDraft.current=changed;setDirty(changed);}if(added.some(p=>!base.products.some(old=>old.id===p.id)))rememberProductCategory(added[0].category,auth.store.id,localStorage);setEditing(null);setError('');setNotice(added.length>1?'Producto y opciones guardados.':'Producto guardado.');if(resumeSale){setScanOnOpen(matched.barcode||'');setResumeSale(false);setSaleOpen(true);}}catch(e){if(e instanceof ApiError&&e.details?.code==='STORE_CONFLICT'){change(next);setEditing(null);setConflict({base,local:next,current:e.details.currentStore});setNotice('Conservamos la ficha. Revisá los datos modificados en otro dispositivo.');if(resumeSale){setResumeSale(false);setSaleOpen(false);}}throw e;}finally{saving.current=false;setBusy(false);}}
 async function archiveProducts(options:Product[],active:boolean){try{await applyProducts(options.map(p=>({...p,active})));}catch(e){setError((e as Error).message);}}

 async function applyProduct(p:Product){await applyProducts([p]);}
 function catalogScan(raw:string){if(!shop)return;setError('');try{const product=findBarcode(shop.products,raw);if(product)editor(product);else{const created=fresh(preferredProductCategory(shop.categories,auth?.store.id,typeof localStorage==='undefined'?null:localStorage));created.barcode=raw.trim();editor(created);}}catch(e){setError((e as Error).message);}}
 async function uploadLogo(file:File,target='logo'){if(!shop)return;setBusy(true);setError('');try{const result=await api('media',{method:'POST',body:file,headers:{'Content-Type':file.type}});edits.current++;hasDraft.current=true;setShop(current=>current?{...current,[target]:result.url}:current);setDirty(true);setNotice('');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function resend(){setBusy(true);setError('');try{const data=await api('auth/resend',{method:'POST',body:'{}'});setNotice(data.message);if(data.devLink)setDevLink(data.devLink);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function cancelSale(sale:Sale){if(dirty){setError('Guardá el catálogo antes de anular una venta.');return;}if(!confirm('¿Anular esta venta y devolver sus productos al stock?'))return;setBusy(true);try{await api('sales/void',{method:'POST',body:JSON.stringify({id:sale.id})});await load();setNotice('Venta anulada. Se devolvieron las existencias.');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 function exportSales(){const rows=[['Fecha','Operacion','Estado','Cliente','Medio','Total ARS'],...sales.map(s=>[s.date,s.id,s.status,s.customer,s.payment,String(s.totalCents/100)])];const csv='\uFEFF'+rows.map(row=>row.map(csvCell).join(';')).join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='deltha-ventas-cargadas.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 if(loading&&!shop)return <main className="panel-loading"><Brand/><p>Abriendo tu negocio…</p></main>;
 if(!shop||!auth)return <main className="panel-loading"><Brand/><p className="alert error">{error||'No pudimos abrir tu panel.'}</p><button className="btn primary" onClick={()=>void load()}>Volver a intentar</button><Link href="/ingresar">Ingresar</Link></main>;
 if(allowedSections(auth.role)&&!allowedSections(auth.role)?.includes(section))return <main className="panel-loading"><Brand/><p>Abriendo tu espacio de trabajo…</p></main>;
 const owner=!auth.role||auth.role==='owner',writable=auth.access?.writable!==false,canSell=writable&&auth.role!=='waiter';
 const business=auth.business,serviceSettings=business?.settings,retail=business?.retail!==false;
 const isServices=shop.businessType==='services';
 const hasServiceTools=owner&&!!serviceSettings?.registered;
 const serviceOperations=hasServiceTools&&!!serviceSettings?.operations;
 function openClosure(kind:ServiceClosureTarget['kind'],id:string){
  if(hasDraft.current){setError('Guardá los cambios del catálogo antes de cerrar una atención.');return;}
  setClosure({kind,id});
 }
 const menuSections=availableSections(auth.role,shop.businessType,writable,business);
 const groups=commerceGroups(menuSections.filter(item=>!preferences.hiddenSections.includes(item.id)));
 const menuDefaults=defaultShortcuts(shop.businessType,auth.role,business);
 const shortcuts=preferences.shortcuts??menuDefaults;
 const currentLabel=menuSections.find(item=>item.id===section)?.label||'Mi negocio';
 function openDestination(target:WorkspaceDestination){
  closeWorkspaceTool();
  if(target.section==='new-sale'){if(canSell)void startSale();return;}
  if(!menuSections.some(item=>item.id===target.section))return;
  navigate(target.section);
  if(target.section==='agenda'){setInquiryOrigin(null);setAgendaFocus({id:target.bookingId,date:target.date,key:Date.now()});}
  if(target.section==='inquiries'){setInquiryFocus(target.inquiryId||'');setInquiryQuote(target.quoteId||'');}
  if(target.query){
   if(['products','stock'].includes(target.section)){setQuery(target.query);setCategory('');}
   if(target.section==='sales'){
    salesParams.current='';setSaleFilter('all');setSalesRange({period:'all',date:today(),start:today().slice(0,7)+'-01',end:today()});setSalesQuery(target.query);setWorkspaceRefresh(value=>value+1);
   }
   if(target.section==='orders')setOrderFocus({query:target.query,status:target.status||'pending',key:Date.now()});
   if(target.section==='fiscal'){setFiscalFocus({query:target.query,status:target.status||'all',key:Date.now()});requestAnimationFrame(()=>document.getElementById('workspace-fiscal-history')?.scrollIntoView({block:'start'}));}
  }
 }
 const rows=shop.products.filter(p=>normalize(p.name+' '+p.category+' '+(p.barcode||'')).includes(normalize(query))&&(!category||p.category===category));
 const expiry=expiryProducts(shop.products,today(),shop.expiryNoticeDays??30) as {id:string;code:string;expiresOn:string;quantity:number|null;productName:string;productId:string;expired:boolean}[],active=shop.products.filter(p=>p.active),saleRows=sales;
 const stockRows=rows.filter(p=>stockFilter==='all'||(stockFilter==='empty'?available(p)===0:p.stock!==null));
 const publicUrl=auth.publicUrl||'/tienda/'+auth.store.slug;
 const previewShop=(shop.products.length?shop:{...shop,products:demoShop(shop.theme).products}) as Shop;
 function openSetup(){if(dirty){setNotice('Guardá o descartá tus cambios antes de abrir el asistente.');return;}setShowTour(false);setShowOnboarding(true);}
 const editor=(p:Product,stock=false)=>{setEditing(p);setStockFocus(stock);};
 return <div className={`dashboard stage-one-dashboard ${dirty?'is-dirty':''}`}>
 <a className="workspace-skip-link" href="#workspace-main">Ir al contenido del panel</a>
 <aside className="dashboard-sidebar stage-one-sidebar">
  <Brand/>
  <div className="sidebar-store"><span className="store-initial">{shop.name.charAt(0)}</span><div><strong>{shop.name}</strong><small>{writable?(shop.published?'Tienda publicada':'Tienda en preparación'):'Acceso pausado'}</small></div></div>
  <WorkspaceNavigation groups={groups} current={section} onSelect={navigate}/>
  <div className="sidebar-bottom">
   {writable&&retail&&<Link href={publicUrl} target="_blank"><Icon name="eye"/>Ver mi tienda <Icon name="arrow" size={15}/></Link>}
   {auth.ownServiceAgenda&&<Link href="/agenda-profesional">Mi agenda profesional</Link>}
   {owner&&<Link href="/agente"><Icon name="heart"/>Mi panel de agente</Link>}
   <button disabled={busy} onClick={()=>void logout()}><Icon name="logout"/>Cerrar sesión</button>
  </div>
 </aside>
 <div className="dashboard-content">
  <header className="dashboard-header stage-one-topbar">
   <div className="topbar-location"><div className="mobile-dashboard-brand"><Brand/></div><span className="topbar-section">{currentLabel}</span></div>
   <div className="topbar-tools">
    <button className="topbar-search" type="button" aria-label="Buscar en Deltha" onClick={()=>setWorkspaceTool('search')}><Icon name="search" size={19}/><span>Buscar</span><kbd>Ctrl K</kbd></button>
    <button className="icon-btn topbar-bell" type="button" aria-label={alerts.unread?'Avisos · '+alerts.unread+' sin leer':'Avisos'} onClick={()=>setWorkspaceTool('alerts')}><Icon name="bell"/>{alerts.unread>0&&<span className="notice-count" aria-hidden="true">{Math.min(alerts.unread,99)}</span>}</button>
    <button type="button" className="icon-btn topbar-help" aria-label="Cómo usar Deltha" onClick={()=>navigate('help')}><Icon name="help"/></button>
    <PanelAppearance {...appearance} compact/>
    {canSell&&<button className="btn primary workspace-main-action" type="button" disabled={busy} onClick={()=>void startSale()}><Icon name="plus"/>Nueva venta</button>}
   </div>
  </header>
  <main className="dashboard-main" id="workspace-main" tabIndex={-1}>
   <div className="panel-heading stage-one-heading"><div>
    {section==='home'&&<p className="workspace-today">{new Date().toLocaleDateString('es-AR',{weekday:'long',day:'numeric',month:'long',timeZone:'America/Argentina/Buenos_Aires'})}</p>}
    <h1>{currentLabel}</h1>
    {section==='home'&&<p>{shop.name}{auth.access?.plan?.name?' · '+auth.access.plan.name:''}</p>}
   </div>{writable&&section==='products'&&<button className="btn primary" onClick={()=>editor(fresh(preferredProductCategory(shop.categories,auth.store.id,typeof localStorage==='undefined'?null:localStorage)))}><Icon name="plus"/>Nuevo producto</button>}</div>
   {draftError&&<p className="alert error" role="alert">{draftError} Conservá esta pestaña abierta hasta resolverlo.</p>}
   {preferencesWarning&&<p className="alert" role="status">{preferencesWarning}</p>}
   {drafts.length>0&&writable&&section!=='sales'&&<button className="draft-resume-banner" onClick={()=>navigate('sales')}><Icon name="clock"/><span>{drafts.length} {drafts.length===1?'venta en curso':'ventas en curso'}</span><strong>Retomar</strong><Icon name="arrow" size={16}/></button>}
 {!auth.user.verified&&<div className="verification-banner"><div><strong>Tu tienda ya tiene su lugar.</strong><p>Confirmá tu correo para abrirla al público.</p></div><button className="btn secondary" disabled={busy} onClick={()=>void resend()}>Reenviar correo</button></div>}{devLink&&<a className="dev-note" href={devLink}>Solo en desarrollo: confirmar correo desde este enlace</a>}
 {error&&<div className="alert error" id="panel-error" role="alert" tabIndex={-1}>{error}{validationIssue?.productId&&<button className="btn secondary" onClick={()=>{const p=shop.products.find(p=>p.id===validationIssue.productId);if(p)editor(p);}}>Revisar {validationIssue.productName}</button>}<button className="text-btn" onClick={()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({storeId:auth.store.id,data:shop},null,2)],{type:'application/json'}));a.download='deltha-borrador.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}}>Descargar mi borrador</button></div>}{notice&&<p className="alert success" role="status">{notice}</p>}
 {auth.fiscal?.unavailable&&<p className="alert">No pudimos leer tu configuración de ARCA. Revisala antes de facturar. <button className="text-btn" onClick={()=>navigate('fiscal')}>Revisar facturación</button></p>}
 {auth.access?.state==='trial'&&<section className="trial-status" aria-label="Estado de la prueba"><div><strong>{Math.max(0,Math.ceil((Date.parse(auth.access.validUntil)-Date.now())/86400000))} días de prueba disponibles</strong><p>Probás Esencial sin tarjeta. Al terminar los 14 días necesitás contratar un plan para seguir vendiendo, facturando y recibir pedidos.</p></div><button className="btn secondary" onClick={()=>navigate('billing')}>Elegir mi plan</button></section>}{auth.access?.writable===false&&<section className="access-paywall" aria-label="Acceso pausado"><span className="eyebrow">TUS DATOS SE CONSERVAN</span><h2>{auth.access.state==='suspended'?'Tu comercio está suspendido.':'Tu prueba o período de acceso terminó.'}</h2><p>{auth.access.state==='suspended'?'Contactá a Deltha para revisar el acceso.':auth.role&&auth.role!=='owner'?'El titular debe renovar el plan del comercio. Tus datos se conservan; podés entrar a tu cuenta y pedir ayuda.':'Contratá un plan desde acá para volver a registrar ventas, modificar el catálogo, facturar y recibir pedidos. No se cobra nada por terminar la prueba.'}</p>{(!auth.role||auth.role==='owner')&&<a className="text-link" href="/api/export" download>Descargar los datos de mi negocio →</a>}</section>}{auth.access?.state==='grace'&&<p className="alert">Tenés una cuota pendiente y un período de gracia del abono anterior. Actualizá el pago desde Plan y pagos.</p>}

 {section==='cash'&&auth.role==='cashier'&&<DrawerPanel/>}{section==='cash'&&owner&&<><FinancePanel serviceOperations={serviceOperations}/>{serviceOperations&&
   <section id="service-accounts" className="panel-card service-panel"><AccountsPanel methods={paymentMethods(shop)} writable={writable}/></section>}</>}{section==='costs'&&<CostsPanel products={shop.products} hospitality={['bar','restaurant'].includes(shop.businessType||'')} onApply={p=>change({...shop,products:shop.products.map(old=>old.id===p.id?{...old,costCents:p.costCents,costRecipe:p.costRecipe,preparationSector:p.preparationSector}:old)})}/>}
 {section==='tables'&&['bar','restaurant'].includes(shop.businessType||'')&&<HospitalityPanel shop={shop} publicUrl={publicUrl} dirty={dirty} role={auth.role} onChanged={()=>void load()} onPaid={sale=>{setFiscalSale(sale);setPrintAfterSale(true);void load();}}/>}
 {section==='orders'&&<OrdersPanel key={orderFocus?.key||'orders'} initialQuery={orderFocus?.query} initialStatus={orderFocus?.status} couponsEnabled={shop.checkoutCouponsEnabled!==false} onReleased={()=>void load()} methods={paymentMethods(shop)} dirty={dirty} onConfirmed={sale=>{setPendingScans([]);setPrintAfterSale(true);setFiscalSale(sale);void load();}} onViewSale={()=>navigate('sales')}/>}
 {section==='fiscal'&&<>{(!auth.role||auth.role==='owner')&&<FiscalSettings onChanged={()=>void load()}/>}<div id="workspace-fiscal-history"><FiscalHistory key={fiscalFocus?.key||'fiscal'} owner={owner} writable={canSell} refresh={workspaceRefresh} shop={retail?shop:{...shop,products:[]}} taxable={auth.fiscal?.vatStatus==='responsable'} onSale={(sale,open)=>{setWorkspaceRefresh(n=>n+1);if(open)openFiscal(sale);void load();}} initialQuery={fiscalFocus?.query} initialStatus={fiscalFocus?.status} onView={d=>{setPrintAfterSale(false);setFiscalDocumentId(d.id);setFiscalSale(d.sale);}}/></div></>}{section==='billing'&&<BillingPanel/>}
 {section==='home'&&writable&&owner&&(isServices||hasServiceTools)&&<ServicesHome business={business} sections={menuSections} needsSetup={shop.onboardingCompleted===false} onSetup={openSetup} onNavigate={navigate}/>}
 {section==='home'&&writable&&serviceOperations&&<section className="panel-card service-panel"><h2>Atención de hoy</h2>
   <ServiceDay scope={scope} refresh={closureRefresh+workspaceRefresh} sections={menuSections} navigate={navigate}/></section>}
 {section==='home'&&(!isServices||retail||!owner)&&<CommerceHome sections={menuSections} shortcuts={shortcuts} preferences={preferences} revision={auth.store.revision} refresh={workspaceRefresh} owner={owner} needsSetup={shop.onboardingCompleted===false} writable={writable} onNavigate={navigate} onCustomize={()=>setWorkspaceTool('preferences')} onOnboarding={openSetup}/>}
 {section==='design'&&<><div className="design-mobile-tabs"><button className={!mobilePreview?'active':''} onClick={()=>setMobilePreview(false)}>Personalizar</button><button className={mobilePreview?'active':''} onClick={()=>setMobilePreview(true)}>Vista previa</button></div><div className={`design-workspace ${mobilePreview?'show-preview':''}`}><section className="panel-card design-controls"><h2>Tu personalidad, primero.</h2><label>Nombre de tu tienda<input maxLength={80} value={shop.name} onChange={e=>change({...shop,name:e.target.value})}/></label><div className="logo-upload"><span>{shop.logo?<img src={shop.logo} alt={shop.name}/>:shop.name.charAt(0)}</span><div><label className="btn secondary upload-label"><Icon name="upload"/>Subir mi logo<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e=>{const file=e.target.files?.[0];if(file)void uploadLogo(file);e.target.value='';}}/></label><small>PNG, JPG o WebP · hasta 3 MB</small>{shop.logo&&<button className="text-btn" onClick={()=>change({...shop,logo:''})}>Quitar logo</button>}</div></div><h3>Elegí una plantilla</h3><div className="theme-picker">{themes.map(t=><button key={t.id} disabled={!auth.access?.plan?.themes?.includes(t.id)} title={auth.access?.plan?.themes?.includes(t.id)?t.name:'Elegí un plan que incluya esta plantilla en Plan y pagos'} className={shop.theme===t.id?'selected':''} onClick={()=>change({...shop,theme:t.id as Shop['theme'],accent:t.accent,background:t.background,font:t.font as Shop['font']})}><span className={'theme-swatch swatch-'+t.id}><i/><i/><i/></span><strong>{t.name}</strong>{!auth.access?.plan?.themes?.includes(t.id)&&<small>Requiere otro plan</small>}{shop.theme===t.id&&<Icon name="check" size={16}/>}</button>)}</div><p className="form-note">Las plantillas disponibles dependen de tu plan. Desde Impulso también podés cambiar colores y letras. Guardá para publicar los cambios.</p><div className="form-grid color-controls"><label>Color principal<div><input disabled={!auth.access?.plan?.customDesign} type="color" aria-label="Color principal" value={shop.accent} onChange={e=>change({...shop,accent:e.target.value})}/><span>{shop.accent}</span></div></label><label>Fondo<div><input disabled={!auth.access?.plan?.customDesign} type="color" aria-label="Fondo" value={shop.background} onChange={e=>change({...shop,background:e.target.value})}/><span>{shop.background}</span></div></label></div><label>Estilo de letras<select disabled={!auth.access?.plan?.customDesign} aria-label="Estilo de letras" value={shop.font} onChange={e=>change({...shop,font:e.target.value as Shop['font']})}><option value="serif">Editorial · Georgia</option><option value="sans">Simple · Arial</option><option value="rounded">Cercana · Trebuchet</option></select></label><label className="btn secondary upload-label">Subir imagen de portada<input disabled={!auth.access?.plan?.customDesign} type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const f=e.target.files?.[0];if(f)void uploadLogo(f,'heroImage');e.target.value='';}}/></label>{shop.heroImage&&<button className="text-btn" onClick={()=>change({...shop,heroImage:''})}>Quitar portada propia</button>}<p className="form-note">Imagen de portada desde Impulso. En Esencial se muestra una foto del catálogo.</p><label className="check"><input type="checkbox" disabled={auth.access?.plan?.id!=='expansion'} checked={shop.showHighlights===true} onChange={e=>change({...shop,showHighlights:e.target.checked})}/>Sección destacada en la portada · Expansión</label>{shop.showHighlights&&<><label>Título de la sección destacada<input maxLength={80} value={shop.highlightTitle||''} onChange={e=>change({...shop,highlightTitle:e.target.value})}/></label><label>Texto de la sección destacada<textarea maxLength={240} value={shop.highlightText||''} onChange={e=>change({...shop,highlightText:e.target.value})}/></label></>}<label className="check motion-setting"><input type="checkbox" checked={shop.animations!==false} onChange={e=>change({...shop,animations:e.target.checked})}/><span>Animaciones suaves en mi tienda<small>Al recorrer la página, ver productos y abrir detalles. Se respeta la preferencia de reducir movimiento del dispositivo.</small></span></label><label>Título de la portada<input maxLength={100} value={shop.headline} onChange={e=>change({...shop,headline:e.target.value})}/></label><label>Texto de bienvenida<textarea maxLength={240} value={shop.subheading} onChange={e=>change({...shop,subheading:e.target.value})}/></label><label>Frase de la barra superior<input maxLength={160} value={shop.description} onChange={e=>change({...shop,description:e.target.value})}/></label></section><aside className="design-preview"><DevicePreview shop={previewShop} slug={auth.store.slug} example={!shop.products.length}/><p className="form-note">Los productos de ejemplo solo aparecen acá. El logo y el color también se usan en los comprobantes de nuevas ventas.</p></aside></div></>}
 {section==='services'&&owner&&serviceSettings&&menuSections.some(item=>item.id==='services')&&<ServiceCatalog settings={serviceSettings} writable={writable}/>}
 {section==='agenda'&&owner&&serviceSettings&&menuSections.some(item=>item.id==='agenda')&&
  <ServiceAgenda key={agendaFocus?.key||'agenda'} focus={agendaFocus} onClosure={serviceOperations?id=>openClosure('booking',id):undefined} operationRefresh={closureRefresh} settings={serviceSettings} writable={writable} publicUrl={publicUrl} origin={inquiryOrigin} onClearOrigin={()=>setInquiryOrigin(null)}/>}
 {section==='inquiries'&&owner&&serviceSettings&&menuSections.some(item=>item.id==='inquiries')&&
  <ServiceInquiries settings={serviceSettings} writable={writable} publicUrl={publicUrl} initialId={inquiryFocus} quoteFocus={inquiryQuote} onClosure={serviceOperations?id=>openClosure('case',id):undefined} operationRefresh={closureRefresh}
   onMeet={item=>{setInquiryOrigin(item);navigate('agenda');}} onQuotes={item=>{setCaseQuote(item);navigate('quotes');}}/>}
 {section==='clients'&&owner&&menuSections.some(item=>item.id==='clients')&&serviceOperations&&<ServiceCRM writable={writable} onNavigate={openDestination}/>}
 {section==='clients'&&owner&&menuSections.some(item=>item.id==='clients')&&!serviceOperations&&<section className="panel-card service-panel">
  <FiscalCustomerDirectory writable={writable} allowContact={!!serviceSettings?.enabled.some(mode=>['appointments','meetings','inquiries'].includes(mode))}
   onHistory={(_id,name)=>{navigate('fiscal');setFiscalFocus({query:name,status:'all',key:Date.now()});}}/>
 </section>}
 {section==='quotes'&&owner&&menuSections.some(item=>item.id==='quotes')&&<section className="panel-card service-panel">
  <QuotePanel key={caseQuote?.id||'general'} shop={retail?shop:{...shop,products:[]}} taxable={auth.fiscal?.vatStatus==='responsable'} writable={writable}
   caseScope={caseQuote} onCaseClose={serviceOperations?id=>openClosure('case',id):undefined} onCaseBack={caseQuote?()=>{setInquiryFocus(caseQuote.id);navigate('inquiries');}:undefined} onSale={(sale,open)=>{
   if(open)openFiscal(sale);else setNotice('Venta registrada desde el presupuesto.');void load();
  }}/>
 </section>}
 {section==='products'&&<><CatalogImport disabled={dirty} onApply={(data,base)=>{setAuth({...auth,store:base});change(data);}}/><GroupPrices shop={shop} onApply={change}/><div className="desktop-reader"><CatalogScanner onScan={catalogScan}/></div><ProductCatalog products={shop.products} categories={shop.categories} businessType={shop.businessType} query={query} category={category} onQuery={setQuery} onCategory={setCategory} onEdit={p=>editor(p)} onArchive={archiveProducts} busy={busy} limit={auth.access?.plan.products||300}/></>}

 {section==='categories'&&<CategoryManager shop={shop} onChange={change}/>}
 {section==='stock'&&serviceOperations&&(serviceSettings?.enabled.includes('supplies')||business?.history?.supplies)&&
  <ServiceInventory writable={writable} methods={paymentMethods(shop)} enabled={!!serviceSettings?.enabled.includes('supplies')}/>}
 {section==='stock'&&(!serviceOperations||retail||shop.products.length>0)&&<><div className="panel-filters"><label className="search-label"><Icon name="search"/><input aria-label="Buscar stock" placeholder="Buscar producto…" value={query} onChange={e=>setQuery(e.target.value)}/></label><label>Mostrar<select value={stockFilter} onChange={e=>setStockFilter(e.target.value)}><option value="tracked">Con control de stock</option><option value="empty">Agotados</option><option value="all">Todos los productos</option></select></label></div><div className="stock-list">{stockRows.map(p=><article className="panel-card stock-card" key={p.id}><div><span className={'status-pill '+(available(p)?'published':'')}>{available(p)===null?'Sin control':available(p)===0?'Agotado':p.lotTracking?'Por lotes':'Control activo'}</span><h3>{p.name}</h3><small>{p.category}</small></div><div className="stock-amount"><strong>{available(p)??'—'}</strong><span>{p.basis==='weight'?'gramos':'unidades'} para vender</span>{p.lotTracking&&<small>{p.stock} totales · {p.lots.length} lotes</small>}</div><button className="btn secondary" onClick={()=>editor(p,true)}>{p.stock===null?'Activar control':p.lotTracking?'Ajustar lotes':'Ajustar cantidad'}<Icon name="edit" size={16}/></button></article>)}</div>{!stockRows.length&&<p className="empty panel-card">{shop.products.length?'No hay productos con este filtro. Elegí Todos los productos para activar el control de existencias.':'Primero cargá tus productos para controlar sus existencias.'}</p>}<p className="form-note">Los ajustes se guardan al tocar Guardar producto. El stock de los lotes vencidos se conserva, pero no se puede vender.</p></>}
 {section==='expiry'&&<section className="panel-card"><div className="card-heading"><h2>Lo más cercano, primero.</h2><span className="status-pill">{expiry.length} {expiry.length===1?'fecha':'fechas'}</span></div><p className="muted">Productos y lotes con existencias que vencieron o están por vencer. Los más cercanos aparecen primero.</p><label>¿Cuántos días antes querés ver el aviso?<input type="number" min={0} max={365} step={1} inputMode="numeric" value={Number.isFinite(shop.expiryNoticeDays)?shop.expiryNoticeDays:shop.expiryNoticeDays===undefined?30:''} onChange={e=>change({...shop,expiryNoticeDays:e.target.value===''?NaN:Number(e.target.value)})}/><small>De 0 a 365 días. Guardá los cambios para aplicar el aviso. Se muestra dentro del panel.</small></label><div className="expiry-list">{expiry.map(l=><article key={l.productId+l.id}><span className={'expiry-dot '+(l.expired?'expired':'')}/><div><strong>{l.productName}</strong><small>{l.code} · {l.quantity===null?'Cantidad sin controlar':l.quantity+' en stock'}</small></div><span className={l.expired?'danger-text':''}>{l.expiresOn.split('-').reverse().join('/')}<small>{l.expired?'Vencido':'Próximo a vencer'}</small></span><button className="btn secondary" onClick={()=>editor(shop.products.find(p=>p.id===l.productId)!,true)}>Editar vencimiento</button></article>)}</div>{!expiry.length&&<p className="empty">No hay vencimientos próximos con stock. Cargá una fecha al editar el producto o cada lote.</p>}</section>}
 {section==='sales'&&<><section className="panel-card pending-sales"><div className="card-heading"><h2>Ventas en curso · {drafts.length}</h2><button className="btn secondary" onClick={()=>void startSale()}>Abrir otra venta</button></div><p className="form-note">Se guardan en este navegador hasta confirmarlas o cancelarlas. Podés atender a otra persona y volver después. Todavía no descuentan ni reservan stock.</p><div className="pending-sale-list">{drafts.map(row=><button className="pending-sale" key={row.draft.requestId} onClick={()=>void continueSale(row.draft.requestId)}><strong>{row.draft.customer||'Venta '+row.draft.requestId.slice(0,8).toUpperCase()}</strong><small>{row.draft.mode==='amount'?'Por importe':row.draft.mode==='manual'?(row.draft.manualLines||[]).filter(line=>line.priceText.trim()).length+' ítems libres':row.draft.items.length+' productos'} · {row.draft.submission?'Confirmación por comprobar':'En preparación'}</small><span>Continuar →</span></button>)}</div>{!drafts.length&&<p>No tenés ventas pendientes en este navegador.</p>}</section><div className="overview-metrics sales-metrics"><article><span>{saleFilter==='all'?'Hoy':'Ingresos del período'}</span><strong>{money(saleFilter==='all'?salesSummary.todayCents:salesSummary.totalCents)}</strong><small>Ventas vigentes</small></article><article><span>{saleFilter==='all'?'Total registrado':'Promedio por venta'}</span><strong>{money(saleFilter==='all'?salesSummary.totalCents:salesSummary.count?Math.round(salesSummary.totalCents/salesSummary.count):0)}</strong><small>Importes brutos, sin descontar comisiones</small></article><article><span>Operaciones</span><strong>{salesSummary.count}</strong><small>Ventas vigentes</small></article></div><div className="panel-filters"><label className="search-label"><Icon name="search"/><input aria-label="Buscar ventas" placeholder="Cliente, producto u operación…" maxLength={100} value={salesQuery} onChange={e=>setSalesQuery(e.target.value)}/></label><DateRangeFilter value={salesRange} onChange={setSalesRange} allowAll label="Período de ventas" disabled={historyBusy||moreBusy} onApply={()=>void applySalesDates()}/>{historyBusy&&<span role="status">Actualizando ventas…</span>}<button className="btn secondary" onClick={exportSales}>Descargar planilla</button></div><p className="form-note">Mostramos {sales.length} de {historyCount} movimientos. {saleFilter==='all'?'Los totales incluyen todo el historial.':'Los totales corresponden al período aplicado.'} La búsqueda consulta todo el historial del período. La planilla descarga los movimientos que aparecen cargados.</p><div className="sale-list">{saleRows.map(s=><article className="panel-card sale-card" key={s.id}><div className="sale-card-date"><span>{s.date.split('-').reverse().join('/')}</span><span className={'status-pill '+(s.status==='paid'?'published':'')}>{s.status==='paid'?'Confirmada':'Anulada'}</span></div><div><h3>{s.customer||'Venta de mostrador'}</h3><p>{s.items.map(i=>`${i.name} (${i.quantity} ${i.basis==='weight'?'g':'u.'})`).join(' · ')}</p><small>{s.mode==='amount'?'Por importe · ':''}{s.payment} · {s.id.slice(0,8).toUpperCase()}</small></div><strong className="sale-card-total">{money(s.totalCents)}</strong><div className="row-actions"><button className="btn secondary" onClick={()=>setReceipt(s)}>Comprobante</button><button className="btn secondary" onClick={()=>openFiscal(s)}>Factura / ARCA</button>{s.status!=='void'&&<button className="text-btn danger-text" disabled={busy} onClick={()=>void cancelSale(s)}>Anular venta</button>}</div></article>)}</div>{nextSales&&<button className="btn secondary full" disabled={moreBusy} onClick={()=>void moreSales()}>{moreBusy?'Cargando ventas anteriores…':'Cargar ventas anteriores'}</button>}{!saleRows.length&&<div className="empty panel-card"><h2>{salesQuery.trim()?'No encontramos ventas con esa búsqueda.':'Tu historial empieza con una venta.'}</h2><p>{salesQuery.trim()?'Probá otro cliente, producto u operación, o cambiá el período.':'Registrá lo que vendés en el local para mantener el stock en orden.'}</p><button className="btn primary" onClick={startSale}>Registrar venta</button></div>}</>}
 {section==='promotions'&&<PromotionsPanel shop={shop} onChange={change}/>}
 {section==='drawer'&&<DrawerPanel/>}{section==='reports'&&<WorkspaceReport/>}{section==='purchases'&&<PurchasesPanel products={shop.products} dirty={dirty} onChanged={()=>void load()}/>}{section==='team'&&serviceOperations&&<ServiceTeamOperations writable={writable} enabled={!!serviceSettings?.enabled.includes('team')} methods={paymentMethods(shop)}/>}{section==='team'&&<TeamPanel allowWaiter={!isServices} canInvite={!isServices||serviceSettings?.enabled.includes('team')===true}/>}{section==='account'&&<><SessionSettings/>{auth.role!=='waiter'&&<PrinterSettings storeId={auth.store.id}/>}<GoogleSettings/><MailPreferences/><section className="panel-card"><h2>Mi cuenta</h2><p>{auth.user.name} · {auth.user.email}</p><Link href="/recuperar">Cambiar mi contraseña</Link><button className="text-btn" onClick={()=>void logout()}>Cerrar sesión</button></section></>}{section==='help'&&<HelpCenter serviceTools={isServices||hasServiceTools} allowedTargets={menuSections.map(item=>item.id)} businessType={shop.businessType||'commerce'} role={auth.role||'owner'} planName={auth.access?.plan?.name} configured={shop.onboardingCompleted!==false} tourComplete={shop.tourCompleted===true} onNavigate={navigate}
 onSetup={owner&&writable?openSetup:undefined} onTour={owner&&writable?()=>setShowTour(true):undefined}/>}
 {section==='settings'&&<div className="settings-columns"><div className="settings-primary"><BusinessSettings shop={shop} profile={business?.profile} onChange={change}/>
 {owner&&serviceSettings?.registered&&<ServiceNoticeSettings tools={serviceSettings} onSaved={()=>setWorkspaceRefresh(n=>n+1)}/>}
 {serviceSettings?.registered&&<ServicePreferencesPanel key={auth.store.id+':'+serviceSettings.revision} settings={serviceSettings} writable={writable} onChanged={()=>void load()}/>}
 {retail&&<QrSettings shop={shop} url={publicUrl} onChange={change}/>}<section className="panel-card"><h2>Los datos de tu negocio.</h2><label>Nombre comercial<input required maxLength={80} value={shop.name} onChange={e=>change({...shop,name:e.target.value})}/></label>{isServices&&!retail&&<div className="logo-upload">
 <span>{shop.logo?<img src={shop.logo} alt={shop.name}/>:shop.name.charAt(0)}</span><div>
 <label className="btn secondary upload-label">Subir logo de mi negocio<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy}
 onChange={event=>{const file=event.target.files?.[0];if(file)void uploadLogo(file);event.target.value='';}}/></label>
 {shop.logo&&<button type="button" className="text-btn" onClick={()=>change({...shop,logo:''})}>Quitar logo</button>}
 </div></div>}{isServices&&!retail&&auth.access?.plan?.customDesign&&<label>Color de la agenda pública
 <input type="color" value={shop.accent} onChange={event=>change({...shop,accent:event.target.value})}/></label>}
 <label>{retail?'WhatsApp para recibir pedidos':'WhatsApp de atención'}<input aria-label={retail?'WhatsApp para recibir pedidos':'WhatsApp de atención'} inputMode="tel" placeholder="Ej.: 5492231234567" maxLength={20} value={shop.whatsapp} onChange={e=>change({...shop,whatsapp:e.target.value})}/><small>Incluí el código de país y el número completo.</small></label><label>Dirección o zona de retiro<input maxLength={180} value={shop.address} onChange={e=>change({...shop,address:e.target.value})}/></label><fieldset className="social-settings"><legend>Redes sociales</legend><p className="form-note">Agregá el @usuario de las redes de tu negocio. Se muestran como enlaces en tu tienda. Dejá vacías las que no uses.</p><div className="form-grid">{socialNetworks.map(network=><label key={network.id}>Usuario de {network.label}<input aria-label={'Usuario de '+network.label} name={'social-'+network.id} maxLength={network.id==='facebook'?80:50} placeholder="@tumarca" autoCapitalize="none" spellCheck={false} value={shop.socials?.[network.id as keyof NonNullable<Shop['socials']>]??(network.id==='instagram'?shop.instagram:'')} onChange={e=>change({...shop,...(network.id==='instagram'?{instagram:e.target.value}:{}),socials:{...shop.socials,[network.id]:e.target.value}})}/></label>)}</div></fieldset>{retail&&<div className="publish-card" id="workspace-publication"><h3>¿Abrimos la vidriera?</h3><p>Confirmá tu correo y completá WhatsApp antes de publicar.</p><label className="check"><input type="checkbox" checked={shop.published} onChange={e=>change({...shop,published:e.target.checked})}/>Tienda publicada y lista para recibir pedidos</label><small>La publicación se aplica al guardar los cambios.</small></div>}</section>{retail&&<DirectorySettings shop={shop} onChange={change}/>}<CommerceSettings shop={shop} onChange={change} retail={retail}/>{(retail||hasServiceTools)&&<CustomDomainSettings/>}</div><aside><SessionSettings/><GoogleSettings/><MailPreferences/><PrinterSettings storeId={auth.store.id}/><section className="panel-card"><h2>Tu cuenta</h2><dl className="account-details"><dt>Correo</dt><dd>{auth.user.email}</dd><dt>Estado</dt><dd>{auth.user.verified?'Correo confirmado':'Pendiente de confirmación'}</dd><dt>Dirección reservada</dt><dd><a href={publicUrl} target="_blank" rel="noreferrer">{publicUrl.replace(/^https?:\/\//,'')}</a></dd><dt>Etapa</dt><dd>{auth.access?.state==='trial'?'Prueba gratis':auth.access?.plan.name||'Ver Plan y pagos'}</dd></dl><div className="account-actions"><Link className="text-link" href="/recuperar">Cambiar mi contraseña <Icon name="arrow" size={16}/></Link><button className="text-btn" disabled={busy} onClick={()=>void logout()}><Icon name="logout" size={17}/>Cerrar sesión</button></div></section><section className="panel-card next-stage"><Icon name="sale" size={26}/><h3>Tu facturación y tu plan</h3><p>Configurá ARCA con los datos de tu comercio y administrá el abono desde el panel.</p><button className="text-btn" onClick={()=>navigate('fiscal')}>Configurar ARCA ↗</button><button className="text-btn" onClick={()=>navigate('billing')}>Plan y pagos ↗</button><a className="text-link" href="/api/export" download>Descargar todos los datos de mi negocio ↗</a><Link className="text-link" href="/agente">Mi panel de agente ↗</Link></section><section className="panel-card"><h3>Privacidad y cuenta</h3><AccountRequests/></section></aside></div>}
 <ContextHelp section={section} showNotice={false}/></main><footer className="dashboard-footer">Deltha · Un lugar para lo que hacés.<a href="https://www.linkedin.com/in/tomasromeo/" target="_blank" rel="noreferrer">Diseño y desarrollo por Tomás Romeo ↗</a></footer></div>
 {conflict&&<StoreConflictReview base={conflict.base} local={conflict.local} current={conflict.current} onClose={()=>setConflict(null)} onApply={(data,current)=>{setAuth({...auth,store:current});change(data);setConflict(null);setError('');setNotice('Revisión aplicada. Guardá los cambios para confirmarla.');}}/>}{dirty&&auth.access?.writable!==false&&<div className="dashboard-savebar"><span><b>Cambios sin guardar</b><small>Aplicalos a tu tienda cuando estén listos.</small></span><button className="btn secondary" disabled={busy} onClick={()=>{if(confirm('¿Descartar los cambios pendientes y recargar tu tienda?'))void load(true);}}>Descartar</button><button className="btn primary" disabled={busy} onClick={()=>void save()}>{busy?'Guardando…':'Guardar cambios'}<Icon name="check"/></button></div>}
 <nav className="dashboard-quick-nav stage-one-dock" aria-label="Accesos rápidos">
  {menuSections.some(item=>item.id==='home')&&<button onClick={()=>navigate('home')} aria-current={section==='home'?'page':undefined}><Icon name="grid"/>Inicio</button>}
  {writable&&menuSections.some(item=>item.id==='agenda')?<button onClick={()=>navigate('agenda')}><Icon name="clock"/>Agenda</button>:
  writable&&<button onClick={()=>navigate(isHospitality(shop.businessType)?'tables':auth.role==='waiter'?'help':'sales')}><Icon name={isHospitality(shop.businessType)?'grid':'sale'}/>{isHospitality(shop.businessType)?'Mesas':auth.role==='waiter'?'Ayuda':'Ventas'}</button>}
  {canSell&&<button className="dock-primary" type="button" disabled={busy} onClick={()=>void startSale()}><Icon name="plus"/>Nueva venta</button>}
  <button type="button" onClick={()=>setWorkspaceTool('menu')} aria-label="Abrir menú del panel"><Icon name="menu"/>Menú</button>
 </nav>
 {workspaceTool==='menu'&&<WorkspaceOverlay title="Menú del panel" className="workspace-menu-dialog" onClose={closeWorkspaceTool}>
  <WorkspaceNavigation groups={groups} current={section} onSelect={id=>{closeWorkspaceTool();navigate(id);}}/>
  <div className="workspace-menu-links">
   <button className="btn secondary" onClick={()=>setWorkspaceTool('preferences')}><Icon name="settings"/>Personalizar panel</button>
   <PanelAppearance {...appearance}/>
   {writable&&retail&&<Link className="btn secondary" href={publicUrl} target="_blank"><Icon name="eye"/>Ver mi tienda</Link>}
   {auth.ownServiceAgenda&&<Link className="btn secondary" href="/agenda-profesional">Mi agenda profesional</Link>}
  {owner&&<Link className="btn secondary" href="/agente">Mi panel de agente</Link>}
   <button className="text-btn" onClick={()=>void logout()}>Cerrar sesión</button>
  </div>
 </WorkspaceOverlay>}
 {workspaceTool==='search'&&<WorkspaceSearch sections={menuSections} canSell={canSell} searchRecords={writable} onClose={closeWorkspaceTool} onSelect={openDestination}/>}
 {workspaceTool==='alerts'&&<WorkspaceNotifications state={alerts} muted={preferences.mutedAlerts} onMuted={mutedAlerts=>savePreferences({...preferences,mutedAlerts})} onNavigate={openDestination} onClose={closeWorkspaceTool}/>}
 {workspaceTool==='preferences'&&<WorkspacePreferences value={preferences} defaults={menuDefaults} sections={menuSections} onClose={closeWorkspaceTool} onSave={next=>{savePreferences(next);closeWorkspaceTool();}}/>}
 {writable&&showOnboarding&&<Onboarding store={auth.store} business={business} scope={scope} planName={auth.access?.plan?.name||'Esencial'} verified={auth.user.verified} initialHidden={preferences.hiddenSections}
  onPause={()=>{try{localStorage.setItem('deltha-onboarding-paused:'+scope,'1');}catch{}setShowOnboarding(false);}}
  onDone={(hiddenSections,review)=>{savePreferences({...preferences,hiddenSections});setShowOnboarding(false);void load();if(review){navigate('settings');requestAnimationFrame(()=>document.getElementById('workspace-publication')?.scrollIntoView({block:'center'}));}}}/>}
 {writable&&showTour&&!showOnboarding&&<PanelTour key={scope+(shop.businessType||'commerce')} businessType={shop.businessType} allowedTargets={menuSections.map(item=>item.id)} storeId={auth.store.id} onNavigate={navigate} onClose={()=>{setShowTour(false);void load();}}/>}
 {editing&&<ProductFamilyEditor products={shop.products} clothing={shop.businessType==='clothing'} hospitality={['bar','restaurant'].includes(shop.businessType||'')} onSaveMany={applyProducts} showVat={auth.fiscal?.vatStatus==='responsable'} initial={editing} categories={shop.categories} focusStock={stockFocus} onClose={()=>{setEditing(null);if(resumeSale){setResumeSale(false);setScanOnOpen('');setSaleOpen(true);}}} onSave={applyProduct}/>}
 {closure&&<ServiceClosure target={closure} onClose={()=>setClosure(null)} onRecorded={()=>{setClosureRefresh(n=>n+1);void load();}}
  onFiscal={sale=>{setClosure(null);openFiscal(sale);}} onAccounts={()=>{setClosure(null);navigate('cash');
    requestAnimationFrame(()=>document.getElementById('service-accounts')?.scrollIntoView({block:'start'}));}}/>}
 {auth.access?.writable!==false&&saleOpen&&saleDraft&&<SaleEditor allowCatalog={retail} couponsEnabled={shop.checkoutCouponsEnabled!==false} vatStatus={auth.fiscal?.vatStatus} key={saleDraft.requestId} onCancel={cancelDraft} onNew={()=>void startSale()} products={shop.products} storageError={draftError} paymentMethods={paymentMethods(shop)} initialDraft={saleDraft} onDraftChange={rememberSale} initialCode={scanOnOpen} pendingScans={pendingScans} onScanHandled={id=>setPendingScans(old=>old.filter(s=>s.id!==id))} onCreateProduct={!retail||auth.role&&auth.role!=='owner'?undefined:(code,draft)=>{if(!rememberSale(draft))return;const product=fresh(preferredProductCategory(shop.categories,auth?.store.id,typeof localStorage==='undefined'?null:localStorage));product.barcode=code;setSaleOpen(false);setResumeSale(true);setStockFocus(false);setEditing(product);}} onClose={()=>{if(pauseSale())setNotice('Venta guardada en Ventas en curso. Podés retomarla cuando quieras.');}} onSaved={sale=>{if(saleDraft)removeDraft(saleDraft.requestId);setSaleOpen(false);setSaleDraft(null);setScanOnOpen('');setPendingScans([]);setPrintAfterSale(true);setFiscalSale(sale);void load();}}/>}{fiscalSale&&<FiscalSaleDialog initialDocumentId={fiscalDocumentId||undefined} onIssued={()=>{setWorkspaceRefresh(value=>value+1);void load();}} canCredit={!auth.role||auth.role==='owner'} storeId={auth.store.id} offerPrint={printAfterSale} sale={fiscalSale} onClose={()=>{setFiscalSale(null);setFiscalDocumentId('');setPrintAfterSale(false);void load();}} onReceipt={()=>{setReceipt(fiscalSale);setFiscalSale(null);setFiscalDocumentId('');}}/>}{receipt&&<Receipt storeId={auth.store.id} offerPrint={printAfterSale} sale={receipt} onClose={()=>{setReceipt(null);setPrintAfterSale(false);}}/>}

 </div>;
}
