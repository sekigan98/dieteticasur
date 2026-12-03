'use client';
import {useState} from 'react';
import {productImageProps} from '../lib/images';
import {ProductArt} from './Icon';
type Props={images:string[];name:string;category:string;initialImage?:string;expanded?:boolean;onOpen?:(image:string)=>void};
export default function ProductGallery({images,name,category,initialImage='',expanded=false,onOpen}:Props){
  const [selected,setSelected]=useState(initialImage),current=images.includes(selected)?selected:images[0];
  return <div className={`product-gallery${expanded?' product-gallery-expanded':''}`}>
    <div className="product-visual">
      {current?<img {...(expanded?{src:current}:productImageProps(current))} alt={name} loading={expanded?'eager':'lazy'} decoding="async"/>:<ProductArt category={category}/>}
      {!current&&<small>Ilustración</small>}
      {onOpen&&<button type="button" className="product-photo-open" aria-label={`Ver detalles de ${name}`} aria-haspopup="dialog" onClick={()=>onOpen(current||'')}><span>Ver detalle <span aria-hidden="true">↗</span></span></button>}
      {expanded&&images.length>1&&<span className="product-photo-count" aria-live="polite">{images.indexOf(current)+1} / {images.length}</span>}
    </div>
    {images.length>1&&<div className="product-photo-tabs" aria-label={`Fotos de ${name}`}>{images.map((src,i)=><button type="button" key={src} aria-label={`Ver foto ${i+1} de ${name}`} aria-pressed={src===current} onClick={()=>setSelected(src)}><img src={productImageProps(src).src} alt="" loading="lazy"/></button>)}</div>}
  </div>;
}
