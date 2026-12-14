'use client';
import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {productAddedEvent} from '../lib/product-feedback.mjs';

export default function ProductAddedNotice(){
  const [mounted,setMounted]=useState(false);
  const [notice,setNotice]=useState<{id:number;name:string}|null>(null);
  const sequence=useRef(0);
  useEffect(()=>{
    setMounted(true);
    let timer:ReturnType<typeof setTimeout>|undefined;
    const added=(event:Event)=>{
      const name=String((event as CustomEvent<{name:string}>).detail?.name||'');
      setNotice({id:++sequence.current,name});
      clearTimeout(timer);timer=setTimeout(()=>setNotice(null),2200);
    };
    window.addEventListener(productAddedEvent,added);
    return()=>{clearTimeout(timer);window.removeEventListener(productAddedEvent,added);};
  },[]);
  if(!mounted)return null;
  // El detalle del producto usa un diálogo nativo: su capa queda por encima del body.
  const target=document.querySelector('dialog[open]')||document.body;
  return createPortal(<>
    <div className="product-added-announcer" role="status" aria-live="polite" aria-atomic="true">{notice&&<span key={notice.id}>Producto agregado. {notice.name}</span>}</div>
    {notice&&<div className="product-added-notice" key={notice.id} aria-hidden="true"><span className="product-added-check">✓</span><div><strong>Producto agregado</strong><span>{notice.name}</span></div></div>}
  </>,target);
}
