'use client';
import {useEffect} from 'react';
export function useDialog(identity:boolean|string=true){useEffect(()=>{
 if(!identity)return;
 const dialog=Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).at(-1);
 if(!dialog)return;
 const before=document.activeElement as HTMLElement|null,overflow=document.body.style.overflow;
 document.body.style.overflow='hidden';
 const focusables=()=>Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]')).filter(el=>el.getClientRects().length>0);
 if(!dialog.contains(document.activeElement))focusables()[0]?.focus({preventScroll:true});
 const trap=(event:KeyboardEvent)=>{if(event.key!=='Tab')return;const list=focusables(),first=list[0],last=list.at(-1);if(!first)return;if(event.shiftKey&&(document.activeElement===first||!dialog.contains(document.activeElement))){event.preventDefault();last?.focus();}else if(!event.shiftKey&&(document.activeElement===last||!dialog.contains(document.activeElement))){event.preventDefault();first.focus();}};
 document.addEventListener('keydown',trap);
 return()=>{document.body.style.overflow=overflow;document.removeEventListener('keydown',trap);if(before?.isConnected)before.focus({preventScroll:true});};
 },[identity]);}
