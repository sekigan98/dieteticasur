'use client';
import {useEffect,useRef,useState} from 'react';
import {money,normalizeName} from '../lib/catalog.mjs';
import {normalizeSaleItems,saleItemsTotal} from '../lib/sales.mjs';
import {sellableOptions,productCategories,optionKey} from '../lib/product-options.mjs';
import type {Product} from '../lib/types';
import type {SaleItem} from '../lib/finance-types';
import {amountCents,centsInput} from '../lib/finance.mjs';

type SaleLineInput={productId:string;variantId?:string;quantity:number;manual?:boolean;name?:string;priceCents?:number};

function ManualSaleLine({item,onChange,onRemove}:{item:SaleItem;onChange:(item:SaleItem)=>string|null;onRemove:()=>void}){
  const [name,setName]=useState(item.name),[amount,setAmount]=useState(centsInput(item.priceCents));
  const nameInput=useRef<HTMLInputElement>(null),amountInput=useRef<HTMLInputElement>(null);
  useEffect(()=>{setName(current=>current.trim()===item.name?current:item.name);nameInput.current?.setCustomValidity('');},[item.name]);
  useEffect(()=>{setAmount(current=>{try{if(current.trim()&&amountCents(current)===item.priceCents)return current;}catch{}return centsInput(item.priceCents);});amountInput.current?.setCustomValidity('');},[item.priceCents]);
  return <article className="manual-sale-line">
    <label>Concepto manual<input ref={nameInput} aria-label={`Concepto manual de ${item.name}`} required maxLength={120} value={name} onChange={e=>{setName(e.target.value);e.currentTarget.setCustomValidity('');e.currentTarget.setCustomValidity(e.target.value.trim()?(onChange({...item,name:e.target.value})||''):'Completá el concepto manual.');}}/><small>Sin peso ni descuento de stock</small></label>
    <label>Importe ($)<input ref={amountInput} aria-label={`Importe manual de ${item.name}`} required inputMode="decimal" value={amount} onChange={e=>{const field=e.currentTarget;setAmount(field.value);field.setCustomValidity('');if(!field.value.trim()){field.setCustomValidity('Ingresá un importe manual mayor que cero.');return;}try{field.setCustomValidity(onChange({...item,priceCents:amountCents(field.value)})||'');}catch(error){field.setCustomValidity((error as Error).message);}}}/></label>
    <strong>{money(item.totalCents)}</strong><button type="button" className="text-link" aria-label={`Quitar de la venta ${item.name}`} onClick={onRemove}>Quitar</button>
  </article>;
}

function SaleQuantityInput({item,onChange}:{item:SaleItem;onChange:(quantity:number)=>string|null}){
  // El texto en edición puede estar vacío; la venta conserva solo cantidades válidas.
  const [value,setValue]=useState(String(item.quantity));
  const input=useRef<HTMLInputElement>(null);
  useEffect(()=>{setValue(String(item.quantity));input.current?.setCustomValidity('');},[item.quantity]);
  return <input ref={input} aria-label={`Cantidad vendida de ${item.name}`} type="number" inputMode="numeric" required min={1} max={item.basis==='weight'?100000:10000} step={1} value={value} onChange={e=>{
    const field=e.currentTarget;setValue(field.value);field.setCustomValidity('');
    if(field.value!==''&&field.validity.valid)field.setCustomValidity(onChange(field.valueAsNumber)||'');
  }}/>;
}

export default function SaleItemsEditor({products,items,historicalItems=[],onChange}:{products:Product[];items:SaleItem[];historicalItems?:SaleItem[];onChange:(items:SaleItem[])=>void}){
  const [query,setQuery]=useState(''),[category,setCategory]=useState(''),[error,setError]=useState('');
  const [manualOpen,setManualOpen]=useState(false),[manualName,setManualName]=useState('Producto pesable'),[manualAmount,setManualAmount]=useState('');
  const available=products.flatMap(p=>sellableOptions(p)) as Product[],categories=[...new Set(available.flatMap(productCategories))] as string[];
  categories.sort((a,b)=>a.localeCompare(b,'es'));

  const matches=available.filter(p=>(!category||productCategories(p).includes(category))&&normalizeName(p.name).includes(normalizeName(query))).sort((a,b)=>a.name.localeCompare(b.name,'es'));
  function update(next:SaleLineInput[]):string|null{try{onChange(normalizeSaleItems(next,products,[...items,...historicalItems]) as SaleItem[]);setError('');return null;}catch(e){const message=(e as Error).message;setError(message);return message;}}
  function add(p:Product){const key=optionKey(p.id,p.variantId),old=items.find(i=>optionKey(i.productId,i.variantId)===key),quantity=p.basis==='weight'?p.baseGrams:1;update(old?items.map(i=>optionKey(i.productId,i.variantId)===key?{...i,quantity:i.quantity+quantity}:i):[...items,{productId:p.id,variantId:p.variantId,quantity}]);}
  function closeManual(){setManualOpen(false);setManualName('Producto pesable');setManualAmount('');setError('');}
  function addManual(){try{const failure=update([...items,{manual:true,productId:`manual-${crypto.randomUUID()}`,name:manualName,quantity:1,priceCents:amountCents(manualAmount)}]);if(!failure)closeManual();}catch(error){setError((error as Error).message);}}
  return <section className="sale-items-editor"><h3>Productos de esta venta</h3><p className="small-note">Los precios se toman del catálogo guardado. Indicá el peso real en gramos o la cantidad de unidades.</p><div className="sale-product-filters"><label className="form-label">Buscar producto<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nombre del producto"/></label><label className="form-label">Categoría<select aria-label="Categoría para registrar venta" value={category} onChange={e=>setCategory(e.target.value)}><option value="">Todas las categorías</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label></div><div className="sale-product-results" aria-label="Productos disponibles para la venta">{matches.slice(0,12).map(p=><button type="button" key={optionKey(p.id,p.variantId)} onClick={()=>add(p)}><span><strong>{p.name}</strong><small>{money(p.priceCents)} / {p.basis==='weight'?`${p.baseGrams} g`:'unidad'}</small></span><span className="sale-add-label">Agregar</span></button>)}{matches.length>12&&<p className="small-note">Hay {matches.length} coincidencias. Escribí un nombre o elegí una categoría para acotar.</p>}{!matches.length&&<p className="small-note">No hay productos disponibles con este filtro.</p>}</div><div className="sale-manual-tools">{!manualOpen?<button type="button" className="button outline" onClick={()=>setManualOpen(true)}>Agregar Producto pesable</button>:<fieldset className="sale-manual-entry"><legend>Producto pesable · importe manual</legend><p>Solo para registrar desde el panel. Ingresá el precio final, sin gramos ni unidades.</p><div className="sale-manual-fields"><label className="form-label">Concepto<input aria-label="Nuevo concepto manual" required maxLength={120} value={manualName} onChange={e=>setManualName(e.target.value)}/></label><label className="form-label">Importe ($)<input aria-label="Nuevo importe manual" required inputMode="decimal" placeholder="Ej.: 5.023,00" value={manualAmount} onChange={e=>{setManualAmount(e.target.value);e.currentTarget.setCustomValidity('Sumá este importe a la venta o cancelá su carga antes de guardar.');}}/></label></div><p className="small-note">Si cobrás un fiado, verificá que ese ingreso no figure ya en la gestión. Esta línea suma al total de la venta.</p><div className="sale-manual-actions"><button type="button" className="button primary" onClick={addManual}>Sumar a la venta</button><button type="button" className="button outline" onClick={closeManual}>Cancelar importe manual</button></div></fieldset>}</div>{items.length>0&&<div className="sale-lines">{items.map(item=>item.manual?<ManualSaleLine key={optionKey(item.productId,item.variantId)} item={item} onChange={next=>update(items.map(i=>optionKey(i.productId,i.variantId)===optionKey(item.productId,item.variantId)?next:i))} onRemove={()=>{onChange(items.filter(i=>optionKey(i.productId,i.variantId)!==optionKey(item.productId,item.variantId)));setError('');}}/>:<article key={optionKey(item.productId,item.variantId)}><div><strong>{item.name}</strong><small>{money(item.priceCents)} / {item.basis==='weight'?`${item.baseGrams} g`:'unidad'}</small></div><label>{item.basis==='weight'?'Gramos':'Unidades'}<SaleQuantityInput item={item} onChange={quantity=>update(items.map(i=>optionKey(i.productId,i.variantId)===optionKey(item.productId,item.variantId)?{...i,quantity}:i))}/></label><strong>{money(item.totalCents)}</strong><button type="button" className="text-link" aria-label={`Quitar de la venta ${item.name}`} onClick={()=>onChange(items.filter(i=>optionKey(i.productId,i.variantId)!==optionKey(item.productId,item.variantId)))}>Quitar</button></article>)}</div>}{error&&<p className="field-error" role="alert">{error}</p>}<div className="sale-products-total"><span>Total de productos</span><strong>{money(saleItemsTotal(items))}</strong></div></section>;
}
