'use client';
import {useState} from 'react';
import type {Product} from '../lib/types';
import QuantityInput from './QuantityInput';

export default function StockEditor({product,onChange}:{product:Product;onChange:(product:Product)=>void}){
 const mode=product.stockMode||'off';
 const unit=product.stockUnit||(product.basis==='weight'?'g':'unit');
 const unitName=unit==='g'?'gramos':'unidades';
 const [recount,setRecount]=useState(false),[count,setCount]=useState('');
 const [lotsReviewed,setLotsReviewed]=useState(false);

 function changeUnit(nextUnit:'g'|'unit'){
  if(nextUnit===unit)return;
  if(mode==='shared'&&!window.confirm('¿Cambiar la unidad de stock? Ingresá el recuento físico en la unidad nueva. Las cantidades y movimientos anteriores quedan en el historial.'))return;
  setRecount(true);
  setCount('');
  setLotsReviewed(false);
  onChange({...product,stockUnit:nextUnit,stockQuantity:0,stockUnits:1,stockRecount:{...product.stockRecount,'':nextUnit},
   variants:product.variants?.map(variant=>({...variant,stockUnits:1})),
   lots:product.lots?.map(lot=>({...lot,quantity:0})),
  });
 }

 return <section className="stock-editor">
  <h3>Stock</h3>
  <label className="form-label">Control de existencias
   <select value={mode} onChange={e=>onChange({...product,stockMode:e.target.value as Product['stockMode'],stockQuantity:product.stockQuantity??0,stockUnits:product.stockUnits??1,stockUnit:unit})}>
    <option value="off">Sin control de stock</option>
    <option value="shared">Un stock compartido por el producto y sus variantes</option>
    {!!product.variants?.length&&<option value="separate">Stock separado para cada variante</option>}
   </select>
  </label>
  {mode==='shared'&&<>
   <div className="settings-grid">
    <label className="form-label">Unidad de stock
     <select value={unit} onChange={e=>changeUnit(e.target.value as 'g'|'unit')}>
      <option value="g">Gramos</option><option value="unit">Unidades individuales</option>
     </select>
    </label>
    <label className="form-label">{recount?`Recuento físico (${unitName})`:'Stock disponible'}
     {recount&&!product.lotTracking
      ?<input type="number" required inputMode="numeric" min={0} max={1000000000} step={1} value={count} onChange={e=>{setCount(e.target.value);onChange({...product,stockQuantity:Number(e.target.value)});}}/>
      :<QuantityInput disabled={product.lotTracking} min={0} max={1000000000} step={1} value={product.stockQuantity??0} onQuantityChange={quantity=>onChange({...product,stockQuantity:quantity})}/>}
    </label>
    {!product.variants?.length&&<label className="form-label">{unitName==='gramos'?'Gramos':'Unidades'} de stock por cada {product.basis==='weight'?'gramo vendido':'unidad vendida'}
     <QuantityInput min={1} max={100000} value={product.stockUnits??1} onQuantityChange={quantity=>onChange({...product,stockUnits:quantity})}/>
    </label>}
   </div>
   {recount&&<div className="warning-box stock-unit-review">
    <p>{product.lotTracking?`Cargá la cantidad real de cada lote en ${unitName}. Se conservan sus códigos y vencimientos.`:`Ingresá las existencias actuales en ${unitName}.`} Revisá el consumo de stock por presentación.</p>
    {product.lotTracking&&<label className="check-label"><input type="checkbox" required checked={lotsReviewed} onChange={e=>setLotsReviewed(e.target.checked)}/>Revisé las cantidades de los lotes en la nueva unidad.</label>}
   </div>}
  </>}
  {product.lotTracking&&<p className="small-note">El stock disponible se calcula con las cantidades de los lotes.</p>}
  {mode!=='off'&&<p className="small-note">Las ventas confirmadas descuentan stock. Para huevos, usá unidades individuales y configurá el consumo de cada variante. Una media docena consume 6 unidades y una docena consume 12.</p>}
  {mode==='separate'&&<p>Configurá las existencias dentro de cada variante.</p>}
 </section>;
}
