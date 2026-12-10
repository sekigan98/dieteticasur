'use client';
import {useState} from 'react';
import type {Catalog,Product} from '../lib/types';
import {filterAdminProducts} from '../lib/sales.mjs';
import {productCategories} from '../lib/product-options.mjs';
import {stockInfo,stockSummary} from '../lib/stock.mjs';

function StockQuantity({value,label,accessibleLabel=label,onApply}:{value:number;label:string;accessibleLabel?:string;onApply:(quantity:number)=>void}){
  const [draft,setDraft]=useState(String(value));
  return <form className="stock-quantity-form" onSubmit={e=>{e.preventDefault();onApply(Number(draft));}}>
    <label className="form-label">{label}<input aria-label={accessibleLabel} type="number" inputMode="numeric" required min={0} max={1000000000} step={1} value={draft} onChange={e=>setDraft(e.target.value)}/></label>
    <button className="button outline" type="submit" disabled={draft!==''&&Number(draft)===value}>Aplicar cantidad</button>
  </form>;
}
function stockState(p:Product){
  if(!p.stockMode||p.stockMode==='off')return 'off';
  const pools=p.stockMode==='separate'?(p.variants||[]).map(v=>stockInfo(p,v.id)):[stockInfo(p)];
  return pools.some(pool=>pool&&pool.available<=0)?'empty':'available';
}
export default function StockPanel({catalog,onChange,onEdit}:{catalog:Catalog;onChange:(c:Catalog)=>void;onEdit:(p:Product)=>void}){
  const [query,setQuery]=useState(''),[scope,setScope]=useState('tracked');
  const tracked=catalog.products.filter(p=>stockState(p)!=='off'),empty=tracked.filter(p=>stockState(p)==='empty');
  const rows=filterAdminProducts(catalog.products,query).filter((p:Product)=>scope==='all'||(scope==='empty'?stockState(p)==='empty':stockState(p)!=='off')) as Product[];
  function patch(p:Product){onChange({...catalog,products:catalog.products.map(old=>old.id===p.id?p:old)});}
  return <section className="stock-panel">
    <h2>Existencias del local</h2>
    <p className="small-note">Las cantidades editables son existencias físicas. Las reservas se restan sólo de la disponibilidad para vender. Aplicá cada cantidad y guardá el catálogo. Las ventas confirmadas descuentan stock automáticamente; los productos con lotes se ajustan desde sus lotes.</p>
    <div className="stock-overview"><span><strong>{tracked.length}</strong> con control</span><span><strong>{empty.length}</strong> con presentaciones agotadas</span></div>
    <div className="admin-toolbar stock-toolbar">
      <label className="form-label">Buscar producto<input type="search" aria-label="Buscar stock" placeholder="Nombre o categoría…" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <label className="form-label"><span className="stock-scope-label">Mostrar</span><select aria-label="Filtrar existencias" value={scope} onChange={e=>setScope(e.target.value)}><option value="tracked">Con control de stock</option><option value="empty">Con presentaciones agotadas</option><option value="all">Todos los productos</option></select></label>
    </div>
    <p className="admin-filter-count" role="status">{rows.length} {rows.length===1?'producto':'productos'}</p>
    <div className="stock-card-list">{rows.map(p=><article className="stock-panel-row" key={p.id}>
      <div className="stock-card-info"><span className={`stock-state ${stockState(p)}`}>{stockState(p)==='off'?'Sin control':stockState(p)==='empty'?'Presentación agotada':'Con existencias'}</span><h3>{p.name}</h3><small>{productCategories(p).join(' · ')}</small><p>{stockSummary(p)}</p>{p.stockMode!=='off'&&<p>Para vender: {p.stockMode==='separate'?(p.variants||[]).map(v=>`${v.name}: ${stockInfo(p,v.id)?.available??0} ${v.basis==='weight'?'g':'unidades'}${v.stockReservedQuantity?' ('+v.stockReservedQuantity+' reservados)':''}`).join(' · '):`${stockInfo(p)?.available??0} ${p.stockUnit==='g'?'g':'unidades'}`}</p>}</div>
      <div className="stock-card-controls">
        {p.lotTracking?<><p className="stock-sellable">Disponible para vender: {p.stockMode==='separate'?(p.variants||[]).map(v=>`${v.name}: ${stockInfo(p,v.id)?.available??0} ${v.basis==='weight'?'g':'unidades'}`).join(' · '):`${stockInfo(p)?.available??0} ${p.stockUnit==='g'?'g':'unidades'}`}</p><p className="small-note">Stock administrado por lotes. Los lotes vencidos no están disponibles para vender.</p><button className="button outline" type="button" onClick={()=>onEdit(p)}>Ajustar por lote</button></>:<>
          {p.stockMode==='shared'&&<StockQuantity key={`${p.id}-${p.stockQuantity}`} value={p.stockQuantity??0} label={`Existencias físicas (${p.stockUnit==='g'?'g':'unidades'})`} accessibleLabel={`Stock disponible de ${p.name}`} onApply={quantity=>patch({...p,stockQuantity:quantity})}/>}
          {p.stockMode==='separate'&&(p.variants||[]).map(v=><StockQuantity key={`${v.id}-${v.stockQuantity}`} value={v.stockQuantity??0} label={`${v.name} (${v.basis==='weight'?'g':'unidades'})`} onApply={quantity=>patch({...p,variants:p.variants?.map(old=>old.id===v.id?{...old,stockQuantity:quantity}:old)})}/>)}
        </>}
        <button type="button" className="text-link" onClick={()=>onEdit(p)}>{stockState(p)==='off'?'Activar control de stock':'Configurar producto y conversiones'}</button>
      </div>
    </article>)}</div>
    {!rows.length&&<p className="empty-state">No hay productos para este filtro. Probá otra búsqueda o elegí Todos los productos.</p>}
  </section>;
}
