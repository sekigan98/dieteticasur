'use client';
import {useRef,useState} from 'react';
import {api} from '../lib/api';
import {money} from '../lib/catalog.mjs';
import {saleDiscountForSubtotal,discountLine} from '../lib/coupons.mjs';
import {manualDiscount} from '../lib/manual-discount.mjs';
import {orderSaleItems,orderRevision} from '../lib/order-edit.mjs';
import {normalizeSaleItems,saleItemsTotal} from '../lib/sales.mjs';
import {centsInput} from '../lib/finance.mjs';
import type {Catalog} from '../lib/types';
import type {SaleItem,SaleDiscount} from '../lib/finance-types';
import SaleItemsEditor from './SaleItemsEditor';
import {useDialog} from './useDialog';

export default function OrderEditDialog({order,catalog:initialCatalog,onClose,onSave}:{order:any;catalog:Catalog;onClose:()=>void;onSave:(values:any,showPdf:boolean)=>Promise<void>}){
 const [catalog,setCatalog]=useState(initialCatalog);
 const originals=orderSaleItems(order.quote) as SaleItem[];
 const [items,setItems]=useState<SaleItem[]>(()=>originals),[notes,setNotes]=useState(order.quote.notes||'');
 const originalDiscount=order.quote.discount;
 const [discountType,setDiscountType]=useState(originalDiscount?.id?'coupon':originalDiscount?.type||'');
 const [discountValue,setDiscountValue]=useState(originalDiscount?.source==='manual'?centsInput(originalDiscount.value):'');
 const [busy,setBusy]=useState(false),[reviewed,setReviewed]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const attempt=useRef<{body:string;id:string}|null>(null);
 useDialog();
 const subtotal=saleItemsTotal(items);
 let discount:SaleDiscount|null=null,discountError='';
 try{
  discount=(discountType==='coupon'?saleDiscountForSubtotal(originalDiscount,subtotal):manualDiscount(discountType,discountValue,subtotal)) as SaleDiscount|null;
 }catch(e){discountError=(e as Error).message;}
 const total=subtotal-(discount?.amountCents||0);
 function change(next:SaleItem[]){setItems(next);setReviewed(false);setError('');}
 async function refresh(){
  setBusy(true);setError('');
  try{
   const fresh=await api('admin/catalog') as Catalog;
   setItems(normalizeSaleItems(items,fresh.products,originals) as SaleItem[]);
   setCatalog(fresh);setReviewed(false);
   setNotice('Stock actualizado. Los artículos originales conservan el precio acordado y los nuevos usan el precio vigente.');
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 async function save(event:React.FormEvent){
  event.preventDefault();setError('');setBusy(true);
  try{
   if(!items.length)throw Error('Dejá al menos un producto. Podés rechazar el pedido si se cancela.');
   if(discountError)throw Error(discountError);
   if(!reviewed)throw Error('Revisá los productos y el total antes de guardar.');
   const values={revision:orderRevision(order),catalogVersion:catalog.version,items:items.map(i=>({productId:i.productId,variantId:i.variantId,quantity:i.quantity})),notes,discount,reviewed:true};
   const body=JSON.stringify(values);
   if(attempt.current?.body!==body)attempt.current={body,id:crypto.randomUUID()};
   const submitter=(event.nativeEvent as SubmitEvent).submitter;
   await onSave({...values,editId:attempt.current!.id},submitter instanceof HTMLButtonElement&&submitter.value==='pdf');
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 return <div className="modal-overlay"><section className="product-editor order-editor" role="dialog" aria-modal="true" aria-labelledby="order-edit-title">
  <div className="drawer-head"><div><span className="eyebrow">{order.reference}</span><h2 id="order-edit-title">Editar pedido pendiente</h2></div><button type="button" className="button outline" disabled={busy} onClick={onClose}>Cerrar edición</button></div>
  <p>Los productos originales conservan el precio del pedido. Los que agregues se toman del catálogo vigente.</p>
  {notice&&<p className="success-box" role="status">{notice}</p>}
  <button type="button" className="text-link" disabled={busy} onClick={()=>void refresh()}>Actualizar catálogo y stock</button>
  <form onSubmit={save}><fieldset className="editor-fields" disabled={busy}>
   <SaleItemsEditor products={catalog.products} items={items} historicalItems={originals} orderMode onChange={change}/>
   <div className="management-form-grid">
    <label className="form-label">Descuento del pedido<select value={discountType} onChange={e=>{setDiscountType(e.target.value);setDiscountValue('');setReviewed(false);}}>
     <option value="">Sin descuento</option>
     {originalDiscount?.id&&<option value="coupon">Cupón {originalDiscount.code}</option>}
     <option value="fixed">Monto fijo</option><option value="percent">Porcentaje</option>
    </select></label>
    {['fixed','percent'].includes(discountType)&&<label className="form-label">{discountType==='fixed'?'Descuento ($)':'Descuento (%)'}
     <input required inputMode="decimal" value={discountValue} onChange={e=>{setDiscountValue(e.target.value);setReviewed(false);}}/>
    </label>}
   </div>
   <label className="form-label">Aclaraciones para el cliente<textarea maxLength={500} value={notes} onChange={e=>{setNotes(e.target.value);setReviewed(false);}}/></label>
   <dl className="sale-charge-summary" aria-live="polite">
    <div><dt>Subtotal</dt><dd>{money(subtotal)}</dd></div>
    {discount&&<div><dt>{discountLine(discount).name}</dt><dd>−{money(discount.amountCents)}</dd></div>}
    <div className="sale-charge-total"><dt>Total a cobrar</dt><dd>{discountError?'—':money(total)}</dd></div>
   </dl>
   {discountError&&<p className="field-error" role="status">{discountError}</p>}
   <label className="check-label"><input type="checkbox" checked={reviewed} required onChange={e=>setReviewed(e.target.checked)}/>Revisé los productos, las cantidades y el total.</label>
   {error&&<p className="error-box" role="alert">{error}</p>}
   <div className="modal-actions"><button type="button" className="button outline" onClick={onClose}>Volver</button><button type="submit" className="button primary" disabled={!reviewed||!items.length||!!discountError}>Guardar cambios</button><button type="submit" className="button outline" value="pdf" disabled={!reviewed||!items.length||!!discountError}>Guardar y ver PDF</button></div>
  </fieldset></form>
 </section></div>;
}
