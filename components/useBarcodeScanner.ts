'use client';
import {useEffect,useRef} from 'react';
import {scannerKey,scannerEditable} from '../lib/scanner.mjs';
export default function useBarcodeScanner(enabled:boolean,onScan:(code:string)=>void){
 const callback=useRef(onScan);callback.current=onScan;
 useEffect(()=>{
  if(!enabled)return;
  let state={text:'',last:0,start:0};
  const handle=(event:KeyboardEvent)=>{
   if(scannerEditable(event.target)||document.querySelector('dialog[open]')||Array.from(document.querySelectorAll('[role="dialog"][aria-modal="true"]')).some(dialog=>!dialog.classList.contains('sale-register-dialog'))){state={text:'',last:0,start:0};return;}
   state=scannerKey(state,event,performance.now());
   if('code' in state){event.preventDefault();event.stopPropagation();callback.current(String(state.code));}
  };
  document.addEventListener('keydown',handle,true);
  return()=>document.removeEventListener('keydown',handle,true);
 },[enabled]);
}
