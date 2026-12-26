'use client';
import {useId,useState} from 'react';
import {api} from '../lib/api';
import {toCents,validateProducts} from '../lib/catalog.mjs';
import type {Catalog,Product} from '../lib/types';
import {Icon} from './Icon';
import EditorFrame from './EditorFrame';
import QuantityInput from './QuantityInput';
import {useDialog} from './useDialog';

export default function NewPurchaseProductDialog({initialName,categories,onSaved,onClose}:{initialName:string;categories:string[];onSaved:(product:Product)=>Promise<void>;onClose:()=>void}){
 useDialog();
 const [id]=useState(()=>`p-${crypto.randomUUID()}`),[name,setName]=useState(initialName),[basis,setBasis]=useState<'unit'|'weight'>('unit'),[baseGrams,setBaseGrams]=useState(100),[price,setPrice]=useState('');
 const [category,setCategory]=useState(()=>{try{const last=JSON.parse(localStorage.getItem('sur-last-product-categories')||'[]');if(Array.isArray(last)&&categories.includes(last[0]))return last[0];}catch{}return categories[0]||'Sin categoría';});
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),categoriesId=useId();
 async function save(event:React.FormEvent){
  event.preventDefault();if(busy)return;setError('');
  try{
   const priceCents=price.trim()?toCents(price):0;
   const [product]=validateProducts([{id,name,category,categories:[category],description:'',basis,baseGrams,min:1,step:1,priceCents,needsPrice:priceCents===0,active:priceCents>0,featured:false,image:'',stockMode:'shared',stockUnit:basis==='weight'?'g':'unit',stockUnits:1,stockQuantity:0}]) as Product[];
   setBusy(true);
   const fresh=await api('admin/catalog',{method:'POST',body:JSON.stringify({action:'addPurchaseProduct',product})}) as Catalog;
   const saved=fresh.products.find(p=>p.id===id);if(!saved)throw Error('El producto se guardó, pero falta actualizar el catálogo. Volvé a intentar para recuperar su detalle.');
   try{localStorage.setItem('sur-last-product-categories',JSON.stringify(saved.categories||[saved.category]));}catch{}
   await onSaved(saved);
  }catch(cause){setError((cause as Error).message);}finally{setBusy(false);}
 }
 return <EditorFrame title="Nuevo producto para la compra" className="purchase-product-dialog" busy={busy} closeLabel="Cerrar nuevo producto de compra" onClose={onClose} footer={<><p className="editor-save-hint">La compra en curso se conserva.</p><div className="editor-save-buttons"><button type="button" className="button outline" disabled={busy} onClick={onClose}>Volver sin crear</button><button type="submit" form="purchase-new-product" className="button primary" disabled={busy}>{busy?'Guardando…':'Guardar y agregar'}<Icon name="check" size={18}/></button></div></>}>
  <form id="purchase-new-product" onSubmit={save}><fieldset disabled={busy} className="purchase-product-fields">
   {error&&<div className="error-box" role="alert">{error}</div>}
   <p>Creá la ficha y sumala a esta compra. Las cantidades y el costo del proveedor se completan al recibir la mercadería.</p>
   <label>Nombre del producto<input aria-label="Nombre del producto nuevo" required maxLength={120} value={name} onChange={event=>setName(event.target.value)}/></label>
   <label>Categoría<input aria-label="Categoría del producto nuevo" required list={categoriesId} maxLength={60} value={category} onChange={event=>setCategory(event.target.value)}/></label><datalist id={categoriesId}>{categories.map(value=><option key={value}>{value}</option>)}</datalist>
   <div className="management-form-grid"><label>Venta y control de stock<select aria-label="Venta del producto nuevo" value={basis} onChange={event=>setBasis(event.target.value as 'unit'|'weight')}><option value="unit">Por unidad / paquete</option><option value="weight">Por peso · stock en gramos</option></select></label>{basis==='weight'&&<label>Base del precio (gramos)<QuantityInput aria-label="Base de precio del producto nuevo" required min={1} max={10000} value={baseGrams} onQuantityChange={setBaseGrams}/></label>}</div>
   <label>Precio al público {basis==='weight'?`por ${baseGrams} g`:'por unidad'} ($) <span className="editor-optional">(opcional)</span><input aria-label="Precio público del producto nuevo" inputMode="decimal" placeholder="Podés completarlo después" value={price} onChange={event=>setPrice(event.target.value)}/></label>
   <div className="purchase-price-note"><Icon name="tag" size={20}/><p>{price.trim()?'Este es el precio de venta al público. El costo del proveedor va separado en la compra.':'Sin precio, queda oculto en la tienda y con un aviso en Productos para completarlo. Igual podés recibir y guardar su stock.'}</p></div>
  </fieldset></form>
 </EditorFrame>;
}
