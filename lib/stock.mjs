import {sellableLotQuantity,fefoOrder,inventoryToday} from './inventory.mjs';
export function reservedByPool(reservations={},except='') {
 const totals={};
 for(const [id,reservation] of Object.entries(reservations)) {
  if(id===except)continue;
  for(const effect of reservation.effects||[])totals[effect.key]=(totals[effect.key]||0)+effect.quantity;
 }
 return totals;
}
export const stockKey=(id,variantId='')=>JSON.stringify([id,variantId]);
export function validateStock(p){
 const stockMode=p.stockMode??'off',stockUnit=p.stockUnit??(p.basis==='weight'?'g':'unit'),stockQuantity=p.stockQuantity??0,stockUnits=p.stockUnits??1;
 if(!['off','shared','separate'].includes(stockMode)||!['g','unit'].includes(stockUnit))throw new Error('Configuración de stock inválida.');
 if(!Number.isSafeInteger(stockQuantity)||stockQuantity<0||stockQuantity>1000000000||!Number.isSafeInteger(stockUnits)||stockUnits<1||stockUnits>100000)throw new Error('El stock debe ser entero, no negativo; revisá el consumo por presentación.');
 if(stockMode==='separate'&&!p.variants?.length)throw new Error('Para stock separado agregá variantes o elegí stock compartido.');
 return{stockMode,stockUnit,stockQuantity,stockUnits};
}
export function stockInfo(p,variantId=''){
 if(!p||!p.stockMode||p.stockMode==='off')return null;
 const variant=variantId?p.variants?.find(v=>v.id===variantId):null;
 if(variantId&&!variant)return null;
 const separate=p.stockMode==='separate';
 return{key:stockKey(p.id,separate?variantId:''),productId:p.id,variantId:separate?variantId:'',unit:separate?(variant?.basis==='weight'?'g':'unit'):(p.stockUnit||'unit'),available:Math.max(0,(p.lotTracking?(p.lots?sellableLotQuantity(p.lots.filter(l=>l.variantId===(separate?variantId:''))):(separate?(variant?.stockSellableQuantity??variant?.stockQuantity??0):(p.stockSellableQuantity??p.stockQuantity??0))):separate?(variant?.stockQuantity??0):(p.stockQuantity??0))-(separate?(variant?.stockReservedQuantity||0):(p.stockReservedQuantity||0))),factor:separate?1:(variant?.stockUnits??p.stockUnits??1)};
}
export function mirrorStocks(products,pools={},reservations={}){const held=reservedByPool(reservations);return products.map(p=>{
 const own=pools[stockKey(p.id)],lotTracking=p.lotTracking===true;
 const variants=(p.variants||[]).map(v=>{const pool=pools[stockKey(p.id,v.id)];return {...v,stockReservedQuantity:held[stockKey(p.id,v.id)]||0,stockQuantity:pool?.quantity??v.stockQuantity??0,...(lotTracking?{stockSellableQuantity:sellableLotQuantity(pool?.lots||(p.lots||[]).filter(l=>l.variantId===v.id))}:{})};});
 const lots=lotTracking?(p.stockMode==='separate'?variants.flatMap(v=>(pools[stockKey(p.id,v.id)]?.lots||(p.lots||[]).filter(l=>l.variantId===v.id)).map(l=>({...l,variantId:v.id}))):(own?.lots||p.lots||[]).map(l=>({...l,variantId:''}))):[];
 return {...p,variants,stockReservedQuantity:held[stockKey(p.id)]||0,stockQuantity:own?.quantity??p.stockQuantity??0,...(lotTracking?{lots,stockSellableQuantity:sellableLotQuantity(lots)}:{})};
});}
export function reconcileStockPools(previous={},products,{verifyUnitChange}={}){
 const pools=structuredClone(previous);
 function set(key,quantity,unit,p,variantId=''){
  const old=pools[key],unitChanged=old&&old.unit!==unit;
  if(unitChanged&&!verifyUnitChange?.(p,variantId,unit)){
   const variant=(p.variants||[]).find(v=>v.id===variantId),name=p.name+(variant?' · '+variant.name:'');
   const error=new Error('Producto «'+name+'»: confirmá el cambio de unidad y cargá el recuento físico antes de guardar.');
   error.details={productId:p.id,productName:p.name,variantId,field:'stockUnit',previousUnit:old.unit};throw error;
  }
  if(old?.lotTracking&&!p.lotTracking)throw new Error('Este stock ya usa lotes. Conservá el control y dejá en cero los lotes sin existencias.');
  const lots=p.lotTracking?(p.lots||[]).filter(l=>l.variantId===variantId):[];
  if(old?.lots?.some(l=>!lots.some(n=>n.id===l.id)))throw new Error('Los lotes guardados se conservan para el historial. Dejá su cantidad en cero en lugar de eliminarlos.');
  const {revision=0,archive={},...previousStock}=old||{};
  // Cada recuento en otra unidad inicia un stock físico nuevo. El anterior conserva los movimientos que lo usaron.
  const history=unitChanged?{revision:revision+1,archive:{...archive,[revision]:previousStock}}:revision?{revision,archive}:{};
  pools[key]={quantity,unit,...(p.lotTracking?{lotTracking:true,lots}: {}),...history};
 }
 for(const p of products){const tracked=Object.entries(previous).filter(([key,pool])=>pool.lotTracking&&JSON.parse(key)[0]===p.id);if(tracked.some(([key])=>(JSON.parse(key)[1]===''?'shared':'separate')!==p.stockMode))throw new Error('Con lotes guardados no se puede cambiar entre stock compartido y separado. Creá otro producto para cambiar esa configuración.');if(p.stockMode==='shared')set(stockKey(p.id),p.stockQuantity,p.stockUnit,p);if(p.stockMode==='separate')for(const v of p.variants||[])set(stockKey(p.id,v.id),v.stockQuantity??0,v.basis==='weight'?'g':'unit',p,v.id);}
 return pools;
}
export function checkStock(items,products){const usage=new Map();for(const item of items){const p=products.find(p=>p.id===(item.productId||item.id)),s=stockInfo(p,item.variantId);if(!s)continue;const used=(usage.get(s.key)||0)+item.quantity*s.factor;usage.set(s.key,used);if(used>s.available)throw new Error(`Stock insuficiente de ${p.name}. Quedan ${s.available} ${s.unit==='g'?'g':'unidades de stock'} para combinar sus presentaciones.`);}return usage;}
/** Estimate for the internal editor only. The server computes the actual adjustment. */
export function saleStockShortfalls(items,products,previousItems=[]){
 const rows=new Map();
 function add(item,sign){
  if(item.manual||!Number.isSafeInteger(item.quantity))return;
  const product=products.find(p=>p.id===(item.productId||item.id)),stock=stockInfo(product,item.variantId);
  if(!stock)return;
  const variant=stock.variantId?product.variants?.find(v=>v.id===stock.variantId):null;
  const row=rows.get(stock.key)||{...stock,name:product.name+(variant?' · '+variant.name:''),requested:0};
  row.requested+=sign*item.quantity*stock.factor;rows.set(stock.key,row);
 }
 for(const item of items||[])add(item,1);
 for(const item of previousItems||[])add(item,-1);
 return [...rows.values()].filter(row=>row.requested>row.available).map(row=>({...row,quantity:row.requested-row.available}));
}
const itemKey=i=>stockKey(i.productId,i.variantId||'');
/** Una copia de la conversión original permite corregir/anular ventas sin depender del catálogo futuro. */
export function applySaleStock(catalog,current,next,command,{allowShortfall=false}={}){
 const held=reservedByPool(catalog.stockReservations),pools=structuredClone(catalog.stockPools||{}),id=command.entry?.id||command.id;
 if(!['saveEntry','voidEntry','restoreEntry'].includes(command.action))return{pools,changed:false};
 const old=current.entries.find(e=>e.id===id),entry=next.entries.find(e=>e.id===id);if(!entry)return{pools,changed:false};
 if(old?.stockAdjustments?.length)entry.stockAdjustments=structuredClone(old.stockAdjustments);else delete entry.stockAdjustments;
 const adjustments=[];
 const effects=[];
 if(entry.kind==='sale')for(const item of entry.items||[]){
  if(item.manual)continue;
  const prior=old?.stockEffects?.find(s=>s.itemKey===itemKey(item));
  const oldItem=old?.items?.find(i=>itemKey(i)===itemKey(item));
  const p=catalog.products.find(p=>p.id===item.productId),config=stockInfo(p,item.variantId);
  if(!prior&&!config)continue;
  const revision=config?(pools[config.key]?.revision||0):0;
  const s=prior||{...config,itemKey:itemKey(item),name:item.name,baseline:oldItem?.quantity||0,...(revision?{poolRevision:revision}:{})};
  effects.push({...s,quantity:item.quantity,consumed:Math.max(0,item.quantity-(s.baseline||0))*s.factor});
 }
 if(entry.kind==='sale')entry.stockEffects=effects;
 const oldEffects=old?.voided?[]:old?.stockEffects||[],newEffects=entry.voided?[]:effects;
 const keys=new Set([...oldEffects,...newEffects].map(s=>s.itemKey));let changed=false;
 const plans=[];
 // Primero devolver las reducciones; luego consumir aumentos, también entre presentaciones compartidas.
 for(const item of keys){
  const before=oldEffects.find(s=>s.itemKey===item),after=newEffects.find(s=>s.itemKey===item),effect=after||before,key=effect.key;
  const livePool=pools[key],revision=effect.poolRevision||0,historical=revision!==(livePool?.revision||0);
  const pool=historical?livePool?.archive?.[revision]:livePool,reserved=historical?0:held[key]||0;
  const was=before?.consumed||0,want=after?.consumed||0,delta=want-was;
  if(!pool){if(!delta)continue;throw new Error('No se encuentra el stock histórico de esta venta. Actualizá el catálogo.');}
  const allocations=structuredClone(before?.lotAllocations||[]),allocated=allocations.reduce((n,a)=>n+a.quantity,0);
  const legacy=Math.min(Math.max(0,was-allocated),want),kept=[];let retain=Math.max(0,Math.min(was,want)-legacy);
  for(const allocation of allocations){const keep=Math.min(retain,allocation.quantity);retain-=keep;if(keep)kept.push({...allocation,quantity:keep});const returned=allocation.quantity-keep;
   if(returned&&pool.lotTracking){const lot=pool.lots.find(l=>l.id===allocation.lotId);if(!lot)throw new Error('Falta un lote histórico. Restaurá el respaldo de productos antes de corregir la venta.');lot.quantity+=returned;}
  }
  const legacyReturn=Math.max(0,was-allocated-legacy);
  if(legacyReturn&&pool.lotTracking){let lot=pool.lots.find(l=>l.id==='history-unassigned');if(!lot){lot={id:'history-unassigned',code:'Devolución histórica · sin lote',quantity:0,expiresOn:'',receivedOn:'',variantId:before.variantId||'',customFields:[]};pool.lots.push(lot);}lot.quantity+=legacyReturn;}
  if(delta<0){pool.quantity-=delta;changed=true;}
  plans.push({after,effect,historical,pool,held:reserved,protectedLots:pool.lotTracking?Math.min(reserved,sellableLotQuantity(pool.lots)):0,delta,legacy,kept,additional:Math.max(0,want-was)});
 }
 for(const plan of plans){const {after,effect,historical,pool,held,protectedLots,delta,kept,additional}=plan;
  if(delta>0){
   let adjustmentLot=null;
   if(allowShortfall&&command.action==='saveEntry'&&entry.kind==='sale'&&!historical){
    const available=Math.max(0,(pool.lotTracking?sellableLotQuantity(pool.lots,entry.date||inventoryToday()):pool.quantity)-held);
    const quantity=Math.max(0,delta-available);
    if(quantity){
     if(!Number.isSafeInteger(quantity)||pool.quantity+quantity>1000000000)throw new Error('La diferencia de stock supera el límite permitido. Revisá la cantidad de la venta.');
     if(pool.lotTracking){
      const code='Stock no registrado · ventas internas';
      adjustmentLot=pool.lots.find(lot=>lot.code===code&&!lot.expiresOn);
      if(!adjustmentLot){
       if(pool.lots.length>=300)throw new Error('Este producto alcanzó el límite de lotes. Revisá sus lotes antes de registrar la diferencia.');
       adjustmentLot={id:'unregistered-'+globalThis.crypto.randomUUID(),code,quantity:0,expiresOn:'',receivedOn:'',variantId:effect.variantId||'',customFields:[]};pool.lots.push(adjustmentLot);
      }
      adjustmentLot.quantity+=quantity;
     }
     pool.quantity+=quantity;
     const existing=adjustments.find(row=>row.key===effect.key);
     if(existing)existing.quantity+=quantity;
     else adjustments.push({key:effect.key,productId:effect.productId,variantId:effect.variantId||'',name:effect.name,unit:pool.unit,quantity,recordedAt:new Date().toISOString(),reason:'internal-sale',...(adjustmentLot?{lotId:adjustmentLot.id}:{})});
    }
   }
   if(pool.quantity-held<delta)throw new Error(held?'Stock insuficiente: parte de las existencias está reservada en pedidos pendientes. Revisá la disponibilidad o liberá esas reservas.':'Stock insuficiente para registrar o restaurar esta venta. Revisá las cantidades.');
   if(pool.lotTracking){let remaining=additional;const ordered=adjustmentLot?[adjustmentLot,...pool.lots.filter(lot=>lot!==adjustmentLot).sort(fefoOrder)]:[...pool.lots].sort(fefoOrder);for(const lot of ordered){if(lot.expiresOn&&lot.expiresOn<(entry.date||inventoryToday()))continue;const used=Math.min(remaining,lot.quantity);if(used){lot.quantity-=used;const allocation=kept.find(a=>a.lotId===lot.id);if(allocation)allocation.quantity+=used;else kept.push({lotId:lot.id,code:lot.code,expiresOn:lot.expiresOn,quantity:used});remaining-=used;}if(!remaining)break;}
    if(remaining)throw new Error('No hay suficiente stock de lotes vigentes. Revisá los vencimientos antes de registrar la venta.');}
   if(pool.lotTracking&&sellableLotQuantity(pool.lots)<protectedLots)throw new Error('Ese stock está reservado para pedidos pendientes. Revisá los pedidos antes de venderlo.');
   pool.quantity-=delta;changed=true;
  }
  if(after&&pool.lotTracking)after.lotAllocations=kept;
  if(!Number.isSafeInteger(pool.quantity)||pool.quantity<0||pool.quantity>1000000000)throw new Error('El movimiento deja el stock fuera de rango.');
  if(pool.lotTracking&&pool.lots.reduce((n,l)=>n+l.quantity,0)!==pool.quantity)throw new Error('El stock de lotes no coincide con el total. Actualizá el catálogo.');
 }
 if(adjustments.length)entry.stockAdjustments=[...(entry.stockAdjustments||[]),...adjustments];
 return{pools,changed};
}
export const stockSummary=p=>!p.stockMode||p.stockMode==='off'?'Sin control de stock':p.stockMode==='shared'?`${p.stockQuantity??0} ${p.stockUnit==='g'?'g':'unidades'} compartidos${p.stockReservedQuantity?' · '+p.stockReservedQuantity+' reservados':''}`:`Stock separado · ${(p.variants||[]).length} variantes (ver detalle)`;
