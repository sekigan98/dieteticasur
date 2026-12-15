'use client';
import {useEffect,useRef,useState} from 'react';
import {productImageProps} from '../lib/images';
import {ProductArt} from './Icon';
type Props={images:string[];name:string;category:string;initialImage?:string;expanded?:boolean;autoRotate?:boolean;onOpen?:(image:string)=>void};
export default function ProductGallery({images,name,category,initialImage='',expanded=false,autoRotate=false,onOpen}:Props){
  const [selected,setSelected]=useState(initialImage),current=images.includes(selected)?selected:images[0];
  const root=useRef<HTMLDivElement>(null),[paused,setPaused]=useState(false),[stopped,setStopped]=useState(false),[reduced,setReduced]=useState(false),[visible,setVisible]=useState(false);
  const imageKey=images.join('|');
  useEffect(()=>{const media=matchMedia('(prefers-reduced-motion: reduce)'),update=()=>setReduced(media.matches);update();media.addEventListener('change',update);return()=>media.removeEventListener('change',update);},[]);
  useEffect(()=>{const observer=new IntersectionObserver(rows=>setVisible(rows.some(row=>row.isIntersecting)),{threshold:.2});if(root.current)observer.observe(root.current);return()=>observer.disconnect();},[]);
  useEffect(()=>{if(!autoRotate||expanded||paused||stopped||reduced||!visible||images.length<2)return;const timer=setInterval(()=>{if(!document.hidden)setSelected(old=>images[(Math.max(0,images.indexOf(old))+1)%images.length]);},4500);return()=>clearInterval(timer);},[autoRotate,expanded,paused,stopped,reduced,visible,imageKey]);
  return <div ref={root} className={`product-gallery${expanded?' product-gallery-expanded':''}`} onPointerEnter={e=>{if(e.pointerType==='mouse')setPaused(true);}} onPointerLeave={()=>setPaused(false)} onFocusCapture={()=>setPaused(true)} onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))setPaused(false);}}>
    <div className="product-visual">
      {current?<img key={current} className="gallery-current" {...(expanded?{src:current}:productImageProps(current))} alt={name} loading={expanded?'eager':'lazy'} decoding="async"/>:<ProductArt category={category}/>}
      {!current&&<small>Ilustración</small>}
      {onOpen&&<button type="button" className="product-photo-open" aria-label={`Ver detalles de ${name}`} aria-haspopup="dialog" onClick={()=>onOpen(current||'')}><span>Ver detalle <span aria-hidden="true">↗</span></span></button>}
      {expanded&&images.length>1&&<span className="product-photo-count" aria-live="polite">{images.indexOf(current)+1} / {images.length}</span>}
      {autoRotate&&!expanded&&images.length>1&&!reduced&&<button type="button" className="gallery-pause" aria-label={stopped?'Reanudar fotos de '+name:'Pausar fotos de '+name} aria-pressed={stopped} onClick={()=>{if(stopped)setPaused(false);setStopped(!stopped);}}>{stopped?'▶':'Ⅱ'}</button>}
    </div>
    {images.length>1&&<div className="product-photo-tabs" aria-label={`Fotos de ${name}`}>{images.map((src,i)=><button type="button" key={src} aria-label={`Ver foto ${i+1} de ${name}`} aria-pressed={src===current} onClick={()=>{setSelected(src);setStopped(true);}}><img src={productImageProps(src).src} alt="" loading="lazy"/></button>)}</div>}
  </div>;
}
