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
 return{key:stockKey(p.id,separate?variantId:''),productId:p.id,variantId:separate?variantId:'',unit:separate?(variant?.basis==='weight'?'g':'unit'):(p.stockUnit||'unit'),available:separate?(variant?.stockQuantity??0):(p.stockQuantity??0),factor:separate?1:(variant?.stockUnits??p.stockUnits??1)};
}
export function mirrorStocks(products,pools={}){return products.map(p=>({...p,stockQuantity:pools[stockKey(p.id)]?.quantity??p.stockQuantity??0,variants:(p.variants||[]).map(v=>({...v,stockQuantity:pools[stockKey(p.id,v.id)]?.quantity??v.stockQuantity??0}))}));}
export function reconcileStockPools(previous={},products){const pools=structuredClone(previous);function set(key,quantity,unit){if(pools[key]&&pools[key].unit!==unit)throw new Error('No se puede cambiar la unidad de un stock ya creado. Creá otra presentación para cambiar de gramos a unidades.');pools[key]={quantity,unit};}for(const p of products){if(p.stockMode==='shared')set(stockKey(p.id),p.stockQuantity,p.stockUnit);if(p.stockMode==='separate')for(const v of p.variants||[])set(stockKey(p.id,v.id),v.stockQuantity??0,v.basis==='weight'?'g':'unit');}return pools;}
export function checkStock(items,products){const usage=new Map();for(const item of items){const p=products.find(p=>p.id===(item.productId||item.id)),s=stockInfo(p,item.variantId);if(!s)continue;const used=(usage.get(s.key)||0)+item.quantity*s.factor;usage.set(s.key,used);if(used>s.available)throw new Error(`Stock insuficiente de ${p.name}. Quedan ${s.available} ${s.unit==='g'?'g':'unidades de stock'} para combinar sus presentaciones.`);}return usage;}
const itemKey=i=>stockKey(i.productId,i.variantId||'');
/** Una copia de la conversión original permite corregir/anular ventas sin depender del catálogo futuro. */
export function applySaleStock(catalog,current,next,command){
 const pools=structuredClone(catalog.stockPools||{}),id=command.entry?.id||command.id;
 if(!['saveEntry','voidEntry','restoreEntry'].includes(command.action))return{pools,changed:false};
 const old=current.entries.find(e=>e.id===id),entry=next.entries.find(e=>e.id===id);if(!entry)return{pools,changed:false};
 const effects=[];
 if(entry.kind==='sale')for(const item of entry.items||[]){
  if(item.manual)continue;
  const prior=old?.stockEffects?.find(s=>s.itemKey===itemKey(item));
  const oldItem=old?.items?.find(i=>itemKey(i)===itemKey(item));
  const p=catalog.products.find(p=>p.id===item.productId),config=stockInfo(p,item.variantId);
  if(!prior&&!config)continue;
  const s=prior||{...config,itemKey:itemKey(item),name:item.name,baseline:oldItem?.quantity||0};
  effects.push({...s,quantity:item.quantity,consumed:Math.max(0,item.quantity-(s.baseline||0))*s.factor});
 }
 if(entry.kind==='sale')entry.stockEffects=effects;
 const changes=new Map();
 for(const s of old?.voided?[]:old?.stockEffects||[])changes.set(s.key,(changes.get(s.key)||0)+s.consumed);
 for(const s of entry.voided?[]:effects)changes.set(s.key,(changes.get(s.key)||0)-s.consumed);
 let changed=false;
 for(const [key,delta]of changes){if(!delta)continue;const pool=pools[key];if(!pool)throw new Error('No se encuentra el stock histórico de esta venta. Actualizá el catálogo antes de continuar.');const quantity=pool.quantity+delta;if(quantity<0)throw new Error('Stock insuficiente para registrar o restaurar esta venta. Revisá las cantidades.');if(!Number.isSafeInteger(quantity)||quantity>1000000000)throw new Error('El movimiento deja el stock fuera de rango.');pools[key]={...pool,quantity};changed=true;}
 return{pools,changed};
}
export const stockSummary=p=>!p.stockMode||p.stockMode==='off'?'Sin control de stock':p.stockMode==='shared'?`${p.stockQuantity??0} ${p.stockUnit==='g'?'g':'unidades'} compartidos`:`Stock separado · ${(p.variants||[]).length} variantes (ver detalle)`;
