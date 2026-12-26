'use client';
import {useId,useRef,useState} from 'react';
import {normalizeName} from '../lib/catalog.mjs';
import {searchPurchaseOptions} from '../lib/purchase-products.mjs';
import type {Product,ProductVariant,StockInfo} from '../lib/types';
import {Icon} from './Icon';

export type PurchaseOption={p:Product;v?:ProductVariant;s:StockInfo};
export default function PurchaseProductPicker({products,options,selectedKeys,query,onQuery,onAdd,onCreate,disabled=false}:{products:Product[];options:PurchaseOption[];selectedKeys:string[];query:string;onQuery:(value:string)=>void;onAdd:(option:PurchaseOption)=>void;onCreate:(name:string)=>void;disabled?:boolean}){
 const input=useRef<HTMLInputElement>(null),resultsId=useId();
 const [limit,setLimit]=useState(5);
 const matches=searchPurchaseOptions(options,query) as PurchaseOption[];
 const exact=products.some(p=>normalizeName(p.name)===normalizeName(query));
 const withoutStock=query.trim()?products.filter(p=>(!p.stockMode||p.stockMode==='off')&&normalizeName(p.name).includes(normalizeName(query))).slice(0,3):[];
 function change(value:string){onQuery(value);setLimit(5);}
 return <section className="purchase-product-picker" aria-label="Agregar artículos a la compra">
  <div className="purchase-picker-toolbar"><label className="purchase-search-field"><Icon name="search" size={20}/><input ref={input} type="search" aria-label="Buscar producto para la compra" aria-controls={query.trim()?resultsId:undefined} placeholder="Escribí para buscar y agregar…" value={query} disabled={disabled} maxLength={120} autoComplete="off" enterKeyHint="search" onChange={event=>change(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();const first=matches.find(o=>!selectedKeys.includes(o.s.key));if(first)onAdd(first);}if(event.key==='Escape')change('');}}/>{query&&<button type="button" aria-label="Limpiar búsqueda de la compra" disabled={disabled} onClick={()=>{change('');input.current?.focus();}}><Icon name="close" size={18}/></button>}</label><button type="button" className="button outline purchase-create-product" disabled={disabled} onClick={()=>onCreate(query.trim())}><Icon name="plus" size={18}/>Nuevo producto</button></div>
  {query.trim()?<div id={resultsId} className="purchase-search-results"><p className="purchase-search-count" role="status">{matches.length?`${matches.length} ${matches.length===1?'coincidencia':'coincidencias'}`:'No encontramos un artículo disponible con ese nombre.'}</p><ul>{matches.slice(0,limit).map(o=>{const selected=selectedKeys.includes(o.s.key);return <li key={o.s.key}><button type="button" disabled={disabled||selected} onClick={()=>onAdd(o)} aria-label={`${selected?'Ya agregado':'Agregar'} ${o.p.name}${o.v?' · '+o.v.name:''}`}><span><strong>{o.p.name}{o.v?' · '+o.v.name:''}</strong><small>Recibir en {o.s.unit==='g'?'gramos':'unidades individuales'}{o.p.stockMode==='shared'&&o.p.variants?.length?' · stock compartido':''}</small>{o.p.needsPrice&&<em>Precio al público pendiente</em>}</span><span className="purchase-result-action"><Icon name={selected?'check':'plus'} size={20}/>{selected?'Agregado':'Agregar'}</span></button></li>;})}</ul>{matches.length>limit&&<button type="button" className="text-link purchase-more-results" onClick={()=>setLimit(value=>value+10)}>Ver más coincidencias ({matches.length-limit})</button>}{withoutStock.map(p=><p className="purchase-stock-note" key={p.id}><strong>{p.name}</strong> ya existe sin control de stock. Activá su stock desde Productos para recibirlo.</p>)}{!exact&&!matches.length&&<button type="button" className="purchase-create-match" disabled={disabled} onClick={()=>onCreate(query.trim())}><Icon name="plus" size={19}/><span>Crear «{query.trim()}»<small>Se agrega a esta compra sin perder lo cargado.</small></span></button>}</div>:<p className="small-note">Buscá por nombre y tocá el artículo para sumarlo. Si es nuevo, podés crearlo acá y completar su precio al público después.</p>}
 </section>;
}
