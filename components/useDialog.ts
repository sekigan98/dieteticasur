'use client';
import {useEffect} from 'react';

export function useDialog(identity:boolean|string=true){
 useEffect(()=>{
  if(!identity)return;
  const dialog=Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).filter(node=>node.getClientRects().length>0).at(-1);
  if(!dialog)return;
  const before=document.activeElement as HTMLElement|null;
  const overflow=document.body.style.overflow;
  const overlay=dialog.closest<HTMLElement>('.admin-shell .modal-overlay');
  const viewport=window.visualViewport;
  let frame=0;
  function updateViewport(){
   if(!overlay)return;
   overlay.style.setProperty('--dialog-viewport-height',`${viewport?.height||window.innerHeight}px`);
   overlay.style.setProperty('--dialog-viewport-top',`${Math.max(0,viewport?.offsetTop||0)}px`);
  }
  function scheduleViewport(){
   cancelAnimationFrame(frame);
   frame=requestAnimationFrame(updateViewport);
  }
  if(overlay){
   updateViewport();
   viewport?.addEventListener('resize',scheduleViewport);
   viewport?.addEventListener('scroll',scheduleViewport);
   window.addEventListener('resize',scheduleViewport);
  }
  document.body.style.overflow='hidden';
  const focusables=()=>Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),summary,[tabindex="0"]')).filter(el=>el.getClientRects().length>0);
  if(!dialog.contains(document.activeElement))focusables()[0]?.focus({preventScroll:true});
  function trap(event:KeyboardEvent){
   if(event.key!=='Tab'||!dialog||document.querySelector('dialog[open]')||Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).filter(node=>node.getClientRects().length>0).at(-1)!==dialog)return;
   const list=focusables(),first=list[0],last=list.at(-1);
   if(!first)return;
   const focusOutside=!dialog.contains(document.activeElement);
   if(event.shiftKey&&(document.activeElement===first||focusOutside)){
    event.preventDefault();
    last?.focus();
   }else if(!event.shiftKey&&(document.activeElement===last||focusOutside)){
    event.preventDefault();
    first.focus();
   }
  }
  document.addEventListener('keydown',trap);
  return()=>{
   cancelAnimationFrame(frame);
   viewport?.removeEventListener('resize',scheduleViewport);
   viewport?.removeEventListener('scroll',scheduleViewport);
   window.removeEventListener('resize',scheduleViewport);
   overlay?.style.removeProperty('--dialog-viewport-height');
   overlay?.style.removeProperty('--dialog-viewport-top');
   document.body.style.overflow=overflow;
   document.removeEventListener('keydown',trap);
   if(before?.isConnected)before.focus({preventScroll:true});
  };
 },[identity]);
}
