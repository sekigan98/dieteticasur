'use client';
import { useEffect, useRef, useState } from 'react';
import { defaultSettings, lineTotal, money, normalizeName, quantityLabel, validQuantity } from '../lib/catalog.mjs';
import type { Catalog, CartItem, Product } from '../lib/types';
import { api } from '../lib/api';
import { Icon, ProductArt } from './Icon';
import { productImageProps } from '../lib/images';
import {RevealOnScroll} from '../app/RevealOnScroll';
import {productCategories,sellableOptions,resolveProduct,optionKey} from '../lib/product-options.mjs';
import seed from '../data/catalog-seed.json';
import ProductGallery from './ProductGallery';
import ProductDetail, {type AddToCart,type ProductDetailSelection} from './ProductDetail';
import FestiveDecor,{LogoAccessory} from './FestiveDecor';
import {productImages,variantLabel} from '../lib/product-media.mjs';
import {checkStock} from '../lib/stock.mjs';
const initial: Catalog = { ...(seed as Catalog), published: false };

function defaultQuantity(p:Product){return p.basis==='weight'?p.min+Math.max(0,Math.ceil((p.baseGrams-p.min)/p.step))*p.step:p.min;}
function ProductCard({product,add,open}:{product:Product;add:AddToCart;open:(selection:ProductDetailSelection)=>void}){
  const choices=sellableOptions(product) as Product[];
  const [selected,setSelected]=useState(choices[0]?.variantId||'');
  const option=choices.find(p=>p.variantId===selected)||choices[0];
  const [quantity,setQuantity]=useState(()=>defaultQuantity(option||product)),[added,setAdded]=useState(false),[addError,setAddError]=useState('');
  if(!option)return null;
  const enoughStock=!option.stock||quantity*option.stock.factor<=option.stock.available;
  const valid=validQuantity(option,quantity)&&enoughStock;
  return <article className="product-card" data-reveal><div className="product-gallery-wrap"><ProductGallery key={`${option.variantId}:${productImages(option).join('|')}`} images={productImages(option)} name={option.name} category={product.category} onOpen={image=>open({id:product.id,variantId:option.variantId||'',quantity,image})}/>{product.featured&&<span className="tag">Elegido Sur</span>}</div><div className="product-body"><span className="product-category">{productCategories(product).join(' · ')}</span><h3><button type="button" className="product-title-open" aria-haspopup="dialog" onClick={()=>open({id:product.id,variantId:option.variantId||'',quantity,image:productImages(option)[0]||''})}>{product.name}</button></h3>{!!product.variants?.length&&<label className="variant-selector">Presentación o sabor<select aria-label={`Variante de ${product.name}`} value={option.variantId} onChange={e=>{setSelected(e.target.value);const next=choices.find(p=>p.variantId===e.target.value);if(next)setQuantity(defaultQuantity(next));setAdded(false);setAddError('');}}>{choices.map(p=><option key={p.variantId} value={p.variantId}>{variantLabel(product,p)}{p.stock&&p.stock.available<p.min*p.stock.factor?' · Agotado':''}</option>)}</select></label>}<div className="base-price"><strong>{money(option.priceCents)}</strong><span>/ {option.basis==='weight'?`${option.baseGrams} g`:'unidad'}</span></div>{option.stock&&<span className={`product-stock-note ${enoughStock?'':'out-of-stock'}`}>{option.stock.available<option.min*option.stock.factor?'Sin stock':`Disponible: ${Math.floor(option.stock.available/option.stock.factor)} ${option.basis==='weight'?'g':'un.'}`}</span>}<div className="quantity-box"><button aria-label={`Reducir cantidad de ${product.name}`} disabled={quantity<=option.min} onClick={()=>setQuantity(Math.max(option.min,quantity-option.step))}><Icon name="minus" size={16}/></button><label><input aria-label={`Cantidad de ${product.name}`} type="number" min={option.min} max={option.basis==='weight'?10000:100} step={option.step} value={quantity} onChange={e=>{setQuantity(Number(e.target.value));setAddError('');}}/><span>{option.basis==='weight'?'g':'un.'}</span></label><button aria-label={`Aumentar cantidad de ${product.name}`} disabled={quantity+option.step>(option.basis==='weight'?10000:100)||!!option.stock&&(quantity+option.step)*option.stock.factor>option.stock.available} onClick={()=>setQuantity(quantity+option.step)}><Icon name="plus" size={16}/></button></div>{!valid&&<small className="field-error">{!enoughStock?'No alcanza el stock para esa cantidad.':`Mínimo ${option.min}; incrementos de ${option.step}.`}</small>}<button className="add-button" disabled={!valid} onClick={()=>{const failure=add(product,quantity,option.variantId);setAddError(failure||'');if(!failure){setAdded(true);setTimeout(()=>setAdded(false),1500);}}}><span>{added?'Agregado':valid?money(lineTotal(option,quantity)):'Revisá la cantidad'}</span><span>{added?<Icon name="check" size={17}/>:<>Agregar <Icon name="plus" size={17}/></>}</span></button>{addError&&<small className="field-error" role="alert">{addError}</small>}</div></article>;
}
export default function Storefront() {
  const [catalog,setCatalog]=useState<Catalog>(initial), [loading,setLoading]=useState(true), [online,setOnline]=useState(false), [showcase,setShowcase]=useState(true);
  const [search,setSearch]=useState(''), [category,setCategory]=useState(''), [cart,setCart]=useState<CartItem[]>([]), [drawer,setDrawer]=useState(false), [notice,setNotice]=useState('');
  const [customer,setCustomer]=useState(''), [fulfillment,setFulfillment]=useState('local'), [notes,setNotes]=useState(''), [busy,setBusy]=useState(false), [checkoutError,setCheckoutError]=useState(''),[confirmClear,setConfirmClear]=useState(false),[limit,setLimit]=useState(18);
  const [detail,setDetail]=useState<ProductDetailSelection|null>(null);
  const closeButton=useRef<HTMLButtonElement>(null), opener=useRef<HTMLElement|null>(null), checkoutRequest=useRef<AbortController|null>(null), clearCartButton=useRef<HTMLButtonElement>(null);
  async function load() {
    setLoading(true);
    try {const data=await api('catalog') as Catalog; setCatalog(data.products.length?data:initial);setOnline(true);setShowcase(!data.published);}
    catch {setCatalog(initial);setOnline(false);setShowcase(true);} finally {setLoading(false);}
  }
  useEffect(()=>{ void load(); try {const value=JSON.parse(localStorage.getItem('sur-cart-v1')||'[]'); if(Array.isArray(value)) setCart(value.filter(v=>v && typeof v.id==='string' && Number.isSafeInteger(v.quantity)).slice(0,80));}catch{} },[]);
  useEffect(()=>{if(!loading)try{localStorage.setItem('sur-cart-v1',JSON.stringify(cart));}catch{}},[cart,loading]);
  useEffect(()=>{checkoutRequest.current?.abort();setConfirmClear(false);},[cart,customer,fulfillment,notes,drawer]);
  useEffect(()=>{if(!confirmClear)clearCartButton.current?.focus();},[confirmClear]);
  useEffect(()=>()=>{checkoutRequest.current?.abort();},[]);
  useEffect(()=>{
    if(!drawer)return;
    opener.current=document.activeElement as HTMLElement;const previous=document.body.style.overflow;document.body.style.overflow='hidden';closeButton.current?.focus();
    function keyboard(e: KeyboardEvent) {if(e.key==='Escape')setDrawer(false);if(e.key==='Tab'){const list=Array.from(document.querySelectorAll<HTMLElement>('.cart-drawer button:not(:disabled), .cart-drawer input, .cart-drawer textarea, .cart-drawer a')).filter(e=>e.offsetParent!==null);const first=list[0],last=list[list.length-1];if(e.shiftKey && document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey && document.activeElement===last){e.preventDefault();first?.focus();}}}
    document.addEventListener('keydown',keyboard);return()=>{document.body.style.overflow=previous;document.removeEventListener('keydown',keyboard);opener.current?.focus();};
  },[drawer]);
  const settings=catalog.settings||defaultSettings;
  const products=catalog.products.filter(p=>p.active&&sellableOptions(p).length);
  const detailedProduct=detail?products.find(p=>p.id===detail.id):undefined;
  const cats=['',...new Set(products.flatMap(productCategories))] as string[];
  const filtered=products.filter(p=>(!category||productCategories(p).includes(category))&&normalizeName(p.name+' '+productCategories(p).join(' ')+' '+(p.variants||[]).map(v=>v.name).join(' ')).includes(normalizeName(search)));
  const resolved=cart.map(item=>({item,product:resolveProduct(products.find(p=>p.id===item.id),item.variantId) as Product|null}));
  const total=resolved.reduce((sum,{item,product})=>sum+(product&&validQuantity(product,item.quantity)?lineTotal(product,item.quantity):0),0);
  let stockError='';try{checkStock(cart,products);}catch(e){stockError=(e as Error).message;}
  const invalidCart=!!stockError||resolved.some(({item,product})=>!product||!validQuantity(product,item.quantity));
  function add(base:Product,quantity:number,variantId=''):string|null{
    function fail(message:string){setNotice(message);return message;}
    const product=resolveProduct(base,variantId) as Product|null;if(!product)return fail('Este producto ya no está disponible.');
    const key=optionKey(product.id,variantId),existing=cart.find(p=>optionKey(p.id,p.variantId)===key),nextQuantity=(existing?.quantity||0)+quantity;
    if(!validQuantity(product,nextQuantity))return fail('Alcanzaste el máximo por presentación. Podés consultarnos por WhatsApp.');
    if(!existing&&cart.length>=80)return fail('El pedido admite hasta 80 presentaciones.');
    const next=existing?cart.map(i=>optionKey(i.id,i.variantId)===key?{...i,quantity:nextQuantity}:i):[...cart,{id:product.id,variantId,quantity}];
    try{checkStock(next,products);setCart(next);setNotice(`${product.name}: ${quantityLabel(product,quantity)} agregados a tu pedido.`);return null;}catch(e){return fail((e as Error).message);}
  }
  function update(id:string,variantId:string|undefined,quantity:number){setCart(old=>old.map(i=>optionKey(i.id,i.variantId)===optionKey(id,variantId)?{...i,quantity}:i));}
  function emptyCart(){
    checkoutRequest.current?.abort();setCart([]);setConfirmClear(false);setCheckoutError('');setNotice('Vaciaste el carrito.');closeButton.current?.focus();
  }
  async function continueInWhatsApp(e:React.FormEvent){
    e.preventDefault();if(checkoutRequest.current)return;
    const controller=new AbortController();checkoutRequest.current=controller;
    setCheckoutError('');setBusy(true);let timedOut=false;
    const timeout=setTimeout(()=>{timedOut=true;controller.abort();},15000);
    try{
      const result=await api('quote',{method:'POST',signal:controller.signal,body:JSON.stringify({items:cart,customer,fulfillment,notes,catalogVersion:catalog.version})});
      if(!controller.signal.aborted)window.location.assign(result.whatsappUrl);
    }catch(e){
      if(!controller.signal.aborted||timedOut)setCheckoutError(timedOut?'La revisión tardó demasiado. Revisá tu conexión y volvé a intentar.':(e as Error).message);
    }finally{
      clearTimeout(timeout);if(checkoutRequest.current===controller){checkoutRequest.current=null;setBusy(false);}
    }
  }
  return <>
    <RevealOnScroll/><FestiveDecor settings={settings}/>
    <a href="#catalogo" className="skip-link">Ir al catálogo</a>
    <div className="top-strip"><span>DE MAR DEL PLATA, PARA TU DÍA A DÍA</span><span><Icon name="pin" size={13}/> Talcahuano 1046</span></div>
    <header className="site-header"><a className="brand" href="#inicio" aria-label="Dietética Sur, inicio"><span className="brand-mark"><img src="/logo-sur-actual.webp" alt="Dietética Sur"/></span><LogoAccessory theme={settings.festivity?.theme}/></a><nav aria-label="Navegación principal"><a href="#catalogo">Nuestros productos</a><a href="#como-pedir">Cómo pedir</a><a href="#encontranos">Encontranos</a></nav><button className="cart-toggle" onClick={()=>setDrawer(true)}><Icon name="bag"/><span>Mi pedido</span><b>{cart.length}</b></button></header>
    <main id="inicio"><section className="shop-hero"><div className="hero-copy" data-reveal><span className="eyebrow"><i/> NATURALMENTE, A TU MEDIDA</span><h1>Un poquito de esto.<br/>Un montón de <em>bien.</em></h1><p>Tus favoritos de la dietética, en la cantidad que vos elegís. Armá tu pedido y lo coordinamos por WhatsApp.</p><a className="button primary" href="#catalogo">Empezá tu pedido <Icon name="arrow"/></a><div className="hero-note"><Icon name="leaf" size={17}/><span>Por gramos o por unidad. Así de simple.</span></div></div><div className="hero-art" data-reveal><div className="sun-disc"/><div className="sun-ring"/><img className="hero-food" src="/nuts-seeds-cutout.webp" alt="Almendras, nueces, avellanas y semillas"/><div className="hero-sticker"><Icon name="sun" size={26}/><span>Lo bueno<br/><strong>se comparte.</strong></span></div><span className="art-caption">RICOS HÁBITOS, TODOS LOS DÍAS.</span></div></section>
    <div className="service-strip" data-reveal><span><Icon name="leaf"/>Elegí la cantidad que necesitás</span><span><Icon name="pin"/>Retirá en el local o la feria</span>{settings.uberEnabled&&<span><Icon name="truck"/>Coordinamos por Uber Envíos</span>}<span><Icon name="whatsapp"/>Coordiná por WhatsApp</span></div>
    <section className="catalog-section section" id="catalogo"><div className="section-head" data-reveal><div><span className="eyebrow">LA DESPENSA DE TODOS LOS DÍAS</span><h2>¿Qué te llevás hoy?</h2></div><p>Elegí, calculá y sumá.<br/>Nosotros preparamos el resto.</p></div>
    {showcase && <div className="catalog-notice"><Icon name="leaf"/><p><strong>{loading?'Cargando catálogo…':'Vista previa de la lista de precios'}</strong><span>{loading?'Un momento, por favor.':'Los valores provienen del PDF. Falta que el local revise y publique el catálogo para habilitar los pedidos.'}</span></p></div>}
    <div className="catalog-tools"><div className="search-box"><Icon name="search"/><input aria-label="Buscar productos" placeholder="Buscá almendras, granola, semillas…" value={search} onChange={e=>{setSearch(e.target.value);setLimit(18)}}/>{search&&<button onClick={()=>setSearch('')} aria-label="Limpiar búsqueda"><Icon name="close" size={17}/></button>}</div><span>{filtered.length} productos</span></div>
    <div className="category-tabs" aria-label="Filtrar por categoría">{cats.map(c=><button key={c} aria-pressed={c===category} className={c===category?'active':''} onClick={()=>{setCategory(c);setLimit(18)}}>{c||'Todos'}</button>)}</div>
    <div className="product-grid">{filtered.slice(0,limit).map(p=><ProductCard key={p.id} product={p} add={add} open={setDetail}/>)}</div>{!filtered.length&&<div className="empty-state"><Icon name="search" size={32}/><h3>No encontramos ese producto</h3><p>Probá con otro nombre o consultanos por WhatsApp.</p><button className="button outline" onClick={()=>{setSearch('');setCategory('')}}>Ver todos los productos</button></div>}{filtered.length>limit&&<button className="button outline load-more" onClick={()=>setLimit(limit+18)}>Ver más productos <Icon name="plus" size={17}/></button>}
    <p className="catalog-footnote">Los productos se confirman según disponibilidad. Las ilustraciones son orientativas. El envío se coordina aparte.</p></section>
    <section className="how-section section" id="como-pedir"><div className="section-head" data-reveal><div><span className="eyebrow">SIN VUELTAS</span><h2>Tu pedido, en tres pasos.</h2></div><span className="handwritten">¡A tu manera!</span></div><div className="steps-grid"><article data-reveal><span>01</span><Icon name="leaf" size={28}/><h3>Elegí lo que te gusta</h3><p>Buscá tus productos y ajustá los gramos o unidades. Ves el precio al instante.</p></article><article data-reveal><span>02</span><Icon name="bag" size={28}/><h3>Decidí cómo recibirlo</h3><p>Retiro en Talcahuano 1046, en la feria o envío por Uber Envíos a tu cargo.</p></article><article data-reveal><span>03</span><Icon name="whatsapp" size={28}/><h3>Mandanos tu pedido</h3><p>Abrí el resumen en WhatsApp y envialo. Te confirmamos stock y coordinamos la entrega.</p></article></div></section>
    <section className="visit-section section" id="encontranos"><div className="visit-photo" data-reveal><img src="/dietetica-sur-local-2026.webp" alt="Frente del local de Dietética Sur en Mar del Plata" loading="lazy"/><span>Tu dietética de barrio.</span></div><div className="visit-copy" data-reveal><span className="eyebrow">NOS ENCONTRAMOS EN EL SUR</span><h2>Cerca tuyo.<br/>Como nos gusta.</h2><p>Pasá por el local, descubrí algo nuevo y llevate lo que necesitás. Si buscás un producto especial, escribinos.</p><div className="address-line"><Icon name="pin"/><div><strong>{settings.address}</strong><small>{settings.hours}</small></div></div><a className="button primary" href="https://maps.app.goo.gl/hLZXEpiwCf8JuPrZ9" target="_blank" rel="noreferrer">Cómo llegar <Icon name="arrow"/></a><a className="text-link" href="https://www.instagram.com/dieteticasur_mdp/" target="_blank" rel="noreferrer">Seguinos en @dieteticasur_mdp ↗</a></div></section>
    <section className="channel-banner" data-reveal><Icon name="whatsapp" size={37}/><div><h2>Las novedades también se comparten.</h2><p>Ingresos, precios y cosas ricas en nuestro canal de WhatsApp.</p></div><a className="button light" href="https://whatsapp.com/channel/0029VbC7tnF7tkj1Kl6von22" target="_blank" rel="noreferrer">Sumarme al canal <Icon name="arrow"/></a></section></main>
    <footer><div className="footer-brand"><span>Dietética <em>Sur</em></span><p>Natural, rico y en Mar del Plata.</p></div><div><a href={`https://wa.me/${settings.whatsapp}`} target="_blank" rel="noreferrer">Hablemos por WhatsApp ↗</a><a href="/admin/">Administración</a></div><small>© {new Date().getFullYear()} Dietética Sur</small><small className="site-credit">Diseño y desarrollo por <a href="https://www.linkedin.com/in/tomasromeo/" target="_blank" rel="noopener noreferrer">Tomás Romeo</a></small></footer>
    <div className="live-message" role="status" aria-live="polite">{notice}</div>
    {cart.length>0&&!drawer&&!detail&&<button className="mobile-cart" onClick={()=>setDrawer(true)}><span><Icon name="bag"/>Ver mi pedido · {cart.length}</span><strong>{money(total)}</strong></button>}
    {detail&&detailedProduct&&<ProductDetail key={detail.id} product={detailedProduct} initial={detail} add={add} onClose={()=>setDetail(null)}/>}
    {drawer&&<div className="cart-overlay" onClick={e=>{if(e.target===e.currentTarget)setDrawer(false)}}><aside className="cart-drawer" role="dialog" aria-modal="true" aria-labelledby="cart-title"><div className="drawer-head"><div><span className="eyebrow">HECHO A TU MEDIDA</span><h2 id="cart-title">Mi pedido <small>({cart.length})</small></h2></div><button ref={closeButton} className="icon-button" aria-label="Cerrar pedido" onClick={()=>setDrawer(false)}><Icon name="close"/></button></div>
    <div className="drawer-content">{showcase&&<div className="warning-box">Podés probar la calculadora. El local todavía debe revisar y publicar estos precios para recibir pedidos.</div>}
    {!cart.length?<div className="empty-state"><Icon name="bag" size={42}/><h3>Tu pedido empieza acá.</h3><p>Elegí tus favoritos del catálogo.</p><button className="button primary" onClick={()=>setDrawer(false)}>Explorar productos</button></div>:<>
    <div className="cart-tools">{confirmClear?<section className="cart-clear-confirm" aria-labelledby="clear-cart-title"><strong id="clear-cart-title">¿Vaciar el carrito?</strong><p>Se quitarán todos los productos de tu pedido.</p><div className="cart-clear-actions"><button type="button" className="button outline" autoFocus onClick={()=>setConfirmClear(false)}>Cancelar</button><button type="button" className="button clear-cart-confirm-button" onClick={emptyCart}>Sí, vaciar carrito</button></div></section>:<button ref={clearCartButton} type="button" className="cart-clear-button" disabled={busy} onClick={()=>setConfirmClear(true)}><Icon name="trash" size={17}/>Vaciar carrito</button>}</div>
    <div className="cart-items">{resolved.map(({item,product})=><article className="cart-item" key={optionKey(item.id,item.variantId)}><div><h3>{product?.name||'Producto no disponible'}</h3><small>{product?`${money(product.priceCents)} / ${product.basis==='weight'?`${product.baseGrams} g`:'unidad'}`:'Quitalo para continuar.'}</small><div className="cart-quantity">{product&&<><input aria-label={`Editar cantidad de ${product.name}`} type="number" min={product.min} step={product.step} max={product.basis==='weight'?10000:100} value={item.quantity} onChange={e=>update(item.id,item.variantId,Number(e.target.value))}/><span>{product.basis==='weight'?'g':'un.'}</span></>}<button onClick={()=>setCart(old=>old.filter(i=>optionKey(i.id,i.variantId)!==optionKey(item.id,item.variantId)))}>Quitar</button></div></div><strong>{product&&validQuantity(product,item.quantity)?money(lineTotal(product,item.quantity)):'Revisar'}</strong></article>)}</div>
    {stockError&&<p className="error-box" role="alert">{stockError}</p>}
    <form onSubmit={continueInWhatsApp}><fieldset className="delivery-fieldset"><legend>¿Cómo lo recibís?</legend>{[{id:'local',icon:'pin',name:'Retiro en el local',text:settings.address},...(settings.fairEnabled?[{id:'fair',icon:'stall',name:`Retiro en ${settings.fair}`,text:'Coordinamos fecha y horario por WhatsApp.'}]:[]),...(settings.uberEnabled?[{id:'uber',icon:'truck',name:'Envío por Uber Envíos',text:'A tu cargo. Coordinamos por WhatsApp antes de enviarlo.'}]:[])].map(m=><label className={`delivery-option ${fulfillment===m.id?'selected':''}`} key={m.id}><input type="radio" name="fulfillment" checked={fulfillment===m.id} onChange={()=>setFulfillment(m.id)}/><Icon name={m.icon}/><span><strong>{m.name}</strong><small>{m.text}</small></span></label>)}</fieldset><label className="form-label">Tu nombre<input required minLength={2} maxLength={80} autoComplete="given-name" placeholder="¿Cómo te llamás?" value={customer} onChange={e=>setCustomer(e.target.value)}/></label><label className="form-label">Algo que quieras aclararnos <small>(opcional)</small><textarea maxLength={500} placeholder="Variedad, horario de retiro o alguna consulta…" value={notes} onChange={e=>setNotes(e.target.value)}/></label><div className="cart-total"><span>Total de productos</span><strong>{money(total)}</strong></div><p className="small-note">{fulfillment==='uber'?'El costo de Uber Envíos no está incluido. ':'Sin costo de retiro. '}Sujeto a confirmación del local.</p>
    {checkoutError&&<div className="error-box" role="alert">{checkoutError}<button type="button" className="text-link" onClick={()=>{void load();setCheckoutError('')}}>Actualizar catálogo</button></div>}
    <button className="button primary full" disabled={busy||confirmClear||showcase||!online||invalidCart} type="submit"><Icon name="whatsapp"/>{busy?'Revisando precios…':'Continuar en WhatsApp'}</button>
    <p className="small-note" role="status">{busy?'Estamos revisando tu pedido antes de abrir WhatsApp.':'Se abrirá WhatsApp con tu pedido completo. Revisalo y tocá Enviar; el local te confirmará disponibilidad y entrega.'}</p>
    <p className="small-note">Usamos tu nombre y notas para armar el mensaje. No los guardamos en este sitio.</p></form></>}
    </div></aside></div>}
  </>;
}
