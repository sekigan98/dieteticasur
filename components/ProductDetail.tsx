'use client';
import {useEffect,useRef,useState} from 'react';
import type {Product} from '../lib/types';
import {lineTotal,money,quantityLabel,validQuantity} from '../lib/catalog.mjs';
import {productCategories,sellableOptions} from '../lib/product-options.mjs';
import {productImages,showcaseImages,variantLabel} from '../lib/product-media.mjs';
import ProductGallery from './ProductGallery';
import {Icon} from './Icon';
import QuantityInput from './QuantityInput';

export type ProductDetailSelection={id:string;variantId:string;quantity:number;image:string};
export type AddToCart=(product:Product,quantity:number,variantId?:string)=>string|null;
type Props={product:Product;initial:ProductDetailSelection;add:AddToCart;onClose:()=>void};

export default function ProductDetail({product,initial,add,onClose}:Props){
  const dialog=useRef<HTMLDialogElement>(null);
  const choices=sellableOptions(product) as Product[];
  const [selected,setSelected]=useState(initial.variantId),[quantity,setQuantity]=useState(initial.quantity);
  const [feedback,setFeedback]=useState(''),[error,setError]=useState('');
  const option=choices.find(p=>p.variantId===selected)||choices[0];
  useEffect(()=>{
    const element=dialog.current;if(!element)return;
    const opener=document.activeElement as HTMLElement|null,previous=document.body.style.overflow;
    element.showModal();document.body.style.overflow='hidden';
    function trapFocus(event:KeyboardEvent){
      if(event.key!=='Tab')return;
      const controls=Array.from(element!.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])')).filter(control=>control.getClientRects().length>0);
      const first=controls[0],last=controls[controls.length-1];
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
    }
    element.addEventListener('keydown',trapFocus);
    return()=>{element.removeEventListener('keydown',trapFocus);element.close();document.body.style.overflow=previous;if(opener?.isConnected)opener.focus({preventScroll:true});};
  },[]);
  if(!option)return null;
  const needsChoice=!productImages(product).length&&choices.length>1&&showcaseImages(product).length>0&&!selected;
  const images=(needsChoice?showcaseImages(product):productImages(option)) as string[],maximum=option.basis==='weight'?10000:100;
  const enoughStock=!option.stock||quantity*option.stock.factor<=option.stock.available;
  const valid=!needsChoice&&validQuantity(option,quantity)&&enoughStock;
  const description=product.description?.trim();
  function changeQuantity(value:number){setQuantity(value);setFeedback('');setError('');}
  return <dialog ref={dialog} className="product-detail-dialog" aria-modal="true" aria-labelledby="product-detail-title" onCancel={e=>{e.preventDefault();onClose();}} onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
    <div className="product-detail-panel">
      <div className="product-detail-topbar"><span>CONOCÉ LO QUE TE LLEVÁS</span><button type="button" className="icon-button" aria-label="Cerrar detalle del producto" autoFocus onClick={onClose}><Icon name="close"/></button></div>
      <div className="product-detail-layout">
        <div className="product-detail-media"><ProductGallery key={`${option.variantId}:${images.join('|')}`} images={images} name={option.name} category={product.category} initialImage={option.variantId===initial.variantId?initial.image:''} expanded/></div>
        <div className="product-detail-info">
          <span className="product-category">{productCategories(product).join(' · ')}</span>
          <h2 id="product-detail-title">{product.name}</h2>
          {description&&<section className="product-detail-description" aria-label="Descripción del producto"><h3>Acerca de este producto</h3><p>{description}</p></section>}
          {!!product.variants?.length&&<label className="variant-selector">Presentación o sabor<select aria-label={`Variante de ${product.name}`} value={needsChoice?'':option.variantId} onChange={e=>{setSelected(e.target.value);const next=choices.find(p=>p.variantId===e.target.value);if(next)changeQuantity(next.basis==='weight'?next.min+Math.max(0,Math.ceil((next.baseGrams-next.min)/next.step))*next.step:next.min);}}>{needsChoice&&<option value="">Elegí presentación o sabor</option>}{choices.map(p=><option key={p.variantId} value={p.variantId}>{variantLabel(product,p)}{p.stock&&p.stock.available<p.min*p.stock.factor?' · Agotado':''}</option>)}</select></label>}
          <div className="base-price"><strong>{needsChoice?'Desde ':''}{money(needsChoice?Math.min(...choices.map(p=>p.priceCents)):option.priceCents)}</strong><span>{needsChoice?'según presentación':`/ ${option.basis==='weight'?`${option.baseGrams} g`:'unidad'}`}</span></div>
          {option.stock&&<span className={`product-stock-note ${enoughStock?'':'out-of-stock'}`}>{option.stock.available<option.min*option.stock.factor?'Sin stock':`Disponible: ${Math.floor(option.stock.available/option.stock.factor)} ${option.basis==='weight'?'g':'un.'}`}</span>}
          <div className="product-detail-purchase">
            <label className="product-detail-quantity-label" htmlFor="product-detail-quantity">¿Cuánto te llevás?</label>
            <div className="quantity-box"><button type="button" aria-label={`Reducir cantidad de ${product.name}`} disabled={needsChoice||quantity<=option.min} onClick={()=>changeQuantity(Math.max(option.min,quantity-option.step))}><Icon name="minus" size={18}/></button><label><QuantityInput id="product-detail-quantity" disabled={needsChoice} aria-label={`Cantidad de ${product.name}`} min={option.min} max={maximum} step={option.step} value={quantity} onQuantityChange={quantity=>changeQuantity(quantity)}/><span>{option.basis==='weight'?'g':'un.'}</span></label><button type="button" aria-label={`Aumentar cantidad de ${product.name}`} disabled={needsChoice||quantity+option.step>maximum||!!option.stock&&(quantity+option.step)*option.stock.factor>option.stock.available} onClick={()=>changeQuantity(quantity+option.step)}><Icon name="plus" size={18}/></button></div>
            {!valid&&!needsChoice&&<p className="field-error">{needsChoice?'Elegí una presentación o sabor.':!enoughStock?'No alcanza el stock para esa cantidad.':`Mínimo ${option.min}; incrementos de ${option.step}.`}</p>}
            <button type="button" className="button primary product-detail-add" disabled={!valid} onClick={()=>{const failure=add(product,quantity,option.variantId);setError(failure||'');setFeedback(failure?'':`Sumaste ${quantityLabel(option,quantity)} de ${option.name} a tu pedido.`);}}><span>{feedback?'Agregar otra vez':'Agregar al pedido'} <Icon name={feedback?'check':'plus'} size={18}/></span><strong>{valid?money(lineTotal(option,quantity)):needsChoice?'Elegí una opción':'Revisá la cantidad'}</strong></button>
            {error&&<p className="field-error" role="alert">{error}</p>}
            <p className="product-detail-feedback" role="status">{feedback}</p>
            <button type="button" className="product-detail-back" onClick={onClose}>Seguir viendo productos <Icon name="arrow" size={16}/></button>
          </div>
        </div>
      </div>
    </div>
  </dialog>;
}
