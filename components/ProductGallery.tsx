'use client';
import {useState} from 'react';
import {productImageProps} from '../lib/images';
import {ProductArt} from './Icon';
export default function ProductGallery({images,name,category}:{images:string[];name:string;category:string}){const [selected,setSelected]=useState(''),current=images.includes(selected)?selected:images[0];return <div className="product-gallery"><div className="product-visual">{current?<img {...productImageProps(current)} alt={name} loading="lazy" decoding="async"/>:<ProductArt category={category}/ >}{!current&&<small>Ilustración</small>}</div>{images.length>1&&<div className="product-photo-tabs" aria-label={`Fotos de ${name}`}>{images.map((src,i)=><button type="button" key={src} aria-label={`Ver foto ${i+1} de ${name}`} aria-pressed={src===current} onClick={()=>setSelected(src)}><img {...productImageProps(src)} alt="" loading="lazy"/></button>)}</div>}</div>;}
