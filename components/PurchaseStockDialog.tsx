'use client';
import {useState} from 'react';
import {purchaseStockProduct} from '../lib/purchase-stock.mjs';
import type {Product} from '../lib/types';
import EditorFrame from './EditorFrame';
import QuantityInput from './QuantityInput';
import {useDialog} from './useDialog';

export type PurchaseStockSetup={mode:'shared'|'separate';unit:'g'|'unit';units:number;variants:{id:string;units:number}[]};
export default function PurchaseStockDialog({product,onAdd,onClose}:{product:Product;onAdd:(product:Product,setup:PurchaseStockSetup,variantId:string)=>void;onClose:()=>void}){
 useDialog();
 const [setup,setSetup]=useState<PurchaseStockSetup>({mode:product.variants?.length?'separate':'shared',unit:product.basis==='weight'?'g':'unit',units:product.stockUnits||1,variants:(product.variants||[]).map(variant=>({id:variant.id,units:variant.stockUnits||1}))}),[error,setError]=useState('');
 const [variantId,setVariantId]=useState(product.variants?.find(variant=>variant.active)?.id||'');
 function submit(event:React.FormEvent){event.preventDefault();setError('');try{onAdd(purchaseStockProduct(product,setup),setup,setup.mode==='separate'?variantId:'');}catch(cause){setError((cause as Error).message);}}
 return <EditorFrame title="Activar stock para esta compra" className="purchase-product-dialog" closeLabel="Cerrar configuración de stock" onClose={onClose} footer={<><p className="editor-save-hint">Se aplica al recibir la compra.</p><div className="editor-save-buttons"><button type="button" className="button outline" onClick={onClose}>Volver</button><button type="submit" form="purchase-stock-setup" className="button primary">Agregar a la compra</button></div></>}>
  <form id="purchase-stock-setup" onSubmit={submit} className="purchase-product-fields">
   {error&&<p className="error-box" role="alert">{error}</p>}
   <p><strong>{product.name}</strong> todavía no tiene control de stock. Elegí cómo contar la mercadería; luego ingresá la cantidad recibida y su costo.</p>
   {!!product.variants?.length&&<label>Control de existencias<select aria-label="Control de stock para la compra" value={setup.mode} onChange={event=>setSetup({...setup,mode:event.target.value as PurchaseStockSetup['mode']})}><option value="separate">Separado por variante</option><option value="shared">Compartido entre presentaciones</option></select></label>}
   {setup.mode==='shared'?<>
    <label>Contar el stock en<select aria-label="Unidad de stock para la compra" value={setup.unit} onChange={event=>setSetup({...setup,unit:event.target.value as PurchaseStockSetup['unit']})}><option value="g">Gramos</option><option value="unit">Unidades individuales</option></select></label>
    {product.basis==='unit'&&<label>Stock que descuenta una unidad del producto<QuantityInput aria-label="Consumo de stock del producto" min={1} max={100000} required value={setup.units} onQuantityChange={units=>setSetup({...setup,units})}/></label>}
    {product.variants?.map(variant=><label key={variant.id}>{variant.name} · {variant.basis==='weight'?'stock por cada gramo vendido':'stock por presentación'}<QuantityInput aria-label={`Consumo de stock de ${variant.name}`} min={1} max={100000} required value={setup.variants.find(row=>row.id===variant.id)?.units||1} onQuantityChange={units=>setSetup({...setup,variants:setup.variants.map(row=>row.id===variant.id?{...row,units}:row)})}/></label>)}
    <p className="small-note">{setup.unit==='unit'?'Por ejemplo, los huevos se reciben por huevo: docena descuenta 12 y maple 30.':'Los productos a granel se reciben en gramos. Un kilo equivale a 1000 gramos.'}</p>
   </>:<><p className="small-note">Cada variante tendrá sus propias existencias, en gramos o unidades según su forma de venta.</p><label>Variante que vas a recibir<select aria-label="Variante que vas a recibir" required value={variantId} onChange={event=>setVariantId(event.target.value)}>{product.variants?.filter(variant=>variant.active).map(variant=><option key={variant.id} value={variant.id}>{variant.name}</option>)}</select></label></>}
   <p className="purchase-price-note">Se sumará solamente la cantidad recibida en esta compra. Si tenías mercadería anterior, cargá también su recuento en Productos. El precio al público se conserva.</p>
  </form>
 </EditorFrame>;
}
