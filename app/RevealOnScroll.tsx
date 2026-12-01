'use client';
import {useEffect} from 'react';

export function RevealOnScroll(){
  useEffect(()=>{
    const root=document.documentElement,media=window.matchMedia('(prefers-reduced-motion: reduce)');
    if(media.matches||!('IntersectionObserver' in window))return;
    const seen=new WeakSet<Element>();
    const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){entry.target.classList.add('is-visible');observer.unobserve(entry.target);}},{rootMargin:'0px 0px -12px 0px',threshold:.04});
    function discover(){document.querySelectorAll<HTMLElement>('[data-reveal]').forEach(element=>{if(!seen.has(element)){seen.add(element);observer.observe(element);}});}
    root.classList.add('js-reveal');discover();
    const changes=new MutationObserver(discover);changes.observe(document.querySelector('main')||document.body,{childList:true,subtree:true});
    const reduce=()=>{if(media.matches){root.classList.remove('js-reveal');observer.disconnect();changes.disconnect();}};media.addEventListener('change',reduce);
    return()=>{observer.disconnect();changes.disconnect();media.removeEventListener('change',reduce);root.classList.remove('js-reveal');};
  },[]);
  return null;
}
