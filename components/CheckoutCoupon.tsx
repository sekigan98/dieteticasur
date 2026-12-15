'use client';
import {useState} from 'react';
import {api} from '../lib/api';
import {money} from '../lib/catalog.mjs';
import {discountForSubtotal} from '../lib/coupons.mjs';
import type {CartItem,CouponDiscount} from '../lib/types';
export default function CheckoutCoupon({code,onCode,applied,onApplied,items,catalogVersion,subtotal,disabled}:{code:string;onCode:(code:string)=>void;applied:CouponDiscount|null;onApplied:(value:CouponDiscount|null)=>void;items:CartItem[];catalogVersion:string;subtotal:number;disabled:boolean}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 async function apply(){setBusy(true);setError('');try{const result=await api('coupon-preview',{method:'POST',body:JSON.stringify({code,items,catalogVersion})});onCode(result.discount.code);onApplied(result.discount);}catch(e){onApplied(null);setError((e as Error).message);}finally{setBusy(false);}}
 const discount=applied?discountForSubtotal(applied,subtotal):null;
 return <details className="checkout-coupon" open={!!applied||!!error}><summary>Tengo un código de descuento</summary><div className="coupon-checkout-fields"><label className="form-label">Código de descuento<input aria-label="Código de descuento del pedido" maxLength={32} autoComplete="off" disabled={disabled||busy} value={code} onChange={e=>{onCode(e.target.value.toUpperCase());onApplied(null);setError('');}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();if(code.trim())void apply();}}}/></label><button type="button" className="button outline" disabled={disabled||busy||!code.trim()} onClick={()=>void apply()}>{busy?'Comprobando…':'Aplicar código'}</button></div>{discount&&<div className="coupon-applied"><strong>{discount.code} · −{money(discount.amountCents)}</strong><button type="button" className="text-link" disabled={disabled||busy} onClick={()=>{onCode('');onApplied(null);setError('');}}>Quitar código</button><small>Se reserva al enviar el pedido.</small></div>}{error&&<p className="field-error" role="alert">{error}</p>}</details>;
}
