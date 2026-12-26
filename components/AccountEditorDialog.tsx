'use client';
import {useRef,useState} from 'react';
import EditorFrame from './EditorFrame';
import SaleItemsEditor from './SaleItemsEditor';
import CustomerPicker from './CustomerPicker';
import {useDialog} from './useDialog';
import {api} from '../lib/api';
import {arToday} from '../lib/finance.mjs';
import {saleItemsTotal,normalizeSaleItems} from '../lib/sales.mjs';
import {manualDiscount} from '../lib/manual-discount.mjs';
import {money} from '../lib/catalog.mjs';
import type {Catalog} from '../lib/types';
import type {SaleItem,FinanceState,SaleDiscount} from '../lib/finance-types';

export default function AccountEditorDialog({catalog,year,busy,error,onClose,onSave}:{catalog:Catalog;year:number;busy:boolean;error:string;onClose:()=>void;onSave:(command:Record<string,unknown>)=>Promise<FinanceState|null>}){
 useDialog();const id=useRef(''),[products,setProducts]=useState(catalog.products),[items,setItems]=useState<SaleItem[]>([]),[name,setName]=useState(''),[phone,setPhone]=useState(''),[customerId,setCustomerId]=useState(''),[address,setAddress]=useState(''),[notes,setNotes]=useState(''),[date,setDate]=useState(arToday().startsWith(year+'-')?arToday():year+'-01-01'),[type,setType]=useState(''),[value,setValue]=useState(''),[localError,setLocalError]=useState(''),[refreshing,setRefreshing]=useState(false),[notice,setNotice]=useState('');
 const subtotal=saleItemsTotal(items);let discount:SaleDiscount|null=null,pricingError='';try{discount=manualDiscount(type,value,subtotal) as SaleDiscount|null;}catch(e){pricingError=(e as Error).message;}const total=subtotal-(discount?.amountCents||0);
 async function save(event:React.FormEvent){event.preventDefault();setLocalError('');try{if(!name.trim())throw Error('Ingresá el nombre del cliente.');if(!items.length)throw Error('Agregá los productos que quedan fiados.');if(pricingError)throw Error(pricingError);id.current||=crypto.randomUUID();const result=await onSave({action:'createAccount',entry:{id:id.current,date,kind:'sale',saleScope:'single',title:'Fiado · '+name.trim(),category:'Fiados',customer:name,customerId,customerPhone:phone,customerAddress:address,notes,items,amountCents:total,discount,payments:[]}});if(result)onClose();}catch(e){setLocalError((e as Error).message);}}
 return <EditorFrame title="Registrar fiado" className="account-editor-dialog" busy={busy} onClose={onClose} footer={<><div className="sale-checkout-total"><span>Total adeudado</span><strong>{money(total)}</strong></div><button form="account-editor-form" className="button primary" type="submit" disabled={busy||refreshing||!items.length||!name.trim()}>{busy?'Guardando…':'Guardar fiado'}</button></>}>
 <form id="account-editor-form" onSubmit={save}><fieldset disabled={busy||refreshing} className="account-editor-fields">
 <p className="small-note">Queda en Fiados hasta que el cliente lo pague. Los productos entregados se descuentan del stock ahora.</p>
 {(localError||error)&&<p role="alert" className="error-box">{localError||error}</p>}{notice&&<p role="status" className="success-box">{notice}</p>}
 <div className="management-form-grid"><label>Nombre del cliente<input required maxLength={120} value={name} onChange={e=>{setName(e.target.value);setCustomerId('');}}/></label><label>Teléfono (opcional)<input type="tel" maxLength={30} value={phone} onChange={e=>setPhone(e.target.value)}/></label><label>Fecha de entrega<input required type="date" min={year+'-01-01'} max={year+'-12-31'} value={date} onChange={e=>setDate(e.target.value)}/></label></div>
 <details className="account-customer-reuse"><summary>Elegir un cliente guardado</summary><CustomerPicker value={customerId} onSelect={contact=>{setCustomerId(contact?.id||'');setName(contact?.name||'');setPhone(contact?.phone||'');setAddress(contact?.address||'');}}/></details>
 <SaleItemsEditor products={products} items={items} onChange={setItems} hideTotal/>
 <div className="management-form-grid"><label>Descuento (opcional)<select value={type} onChange={e=>{setType(e.target.value);setValue('');}}><option value="">Sin descuento</option><option value="fixed">Monto fijo</option><option value="percent">Porcentaje</option></select></label>{type&&<label>{type==='fixed'?'Descuento ($)':'Descuento (%)'}<input required inputMode="decimal" value={value} onChange={e=>setValue(e.target.value)}/></label>}</div>
 {discount&&<p className="small-note">Subtotal: {money(subtotal)} · Descuento: −{money(discount.amountCents)}</p>}{pricingError&&<p className="small-note" role="status">{pricingError}</p>}
 <label>Notas (opcional)<textarea maxLength={500} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
 <button type="button" className="text-link" onClick={async()=>{setRefreshing(true);setLocalError('');try{const fresh=await api('admin/catalog') as Catalog;setProducts(fresh.products);setItems(normalizeSaleItems(items,fresh.products) as SaleItem[]);setNotice('Precios actualizados. Revisá el total adeudado antes de guardar.');}catch(e){setLocalError((e as Error).message);}finally{setRefreshing(false);}}}>Actualizar precios y stock</button>
 </fieldset></form></EditorFrame>;
}
