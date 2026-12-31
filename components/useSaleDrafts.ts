'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import type {FinanceEntry} from '../lib/finance-types';
import {hasSaleDraftContent} from '../lib/sale-drafts.mjs';
export type DiscountInput={type:''|'fixed'|'percent';value:string};
export type SaleDraft={allowStockShortfall?:boolean;cashReceived?:string;cashCalculatorOpen?:boolean;step?:'products'|'checkout';receipt?:boolean;discountInput?:DiscountInput;entry:FinanceEntry;payments:Record<string,string>;amount:string;saleMode:string;primaryMethod:string;combine:boolean;selectedMethods:string[];recentKeys:string[];generation:string;resetMarker:string;operationId:string;operationPayload?:string};
type StoredDraft={revision:string;updatedAt:string;draft:SaleDraft};
const prefix='sur-sale-draft-v1:';
function read(id:string):StoredDraft|null{try{const row=JSON.parse(localStorage.getItem(prefix+id)||'null');return row?.draft?.entry?.id===id&&row?.draft?.entry?.kind==='sale'&&row.revision?row:null;}catch{return null;}}
function list(){const rows:StoredDraft[]=[];for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(key?.startsWith(prefix)){const row=read(key.slice(prefix.length));if(row&&hasSaleDraftContent(row.draft))rows.push(row);}}return rows.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));}
export default function useSaleDrafts(){
 const [drafts,setDrafts]=useState<StoredDraft[]>([]),[draftError,setDraftError]=useState('');
 const revision=useRef<Record<string,string>>({});
 const refresh=useCallback(()=>{try{setDrafts(list());}catch{setDraftError('No se pudo acceder al guardado de ventas de este navegador.');}},[]);
 useEffect(()=>{refresh();window.addEventListener('storage',refresh);return()=>window.removeEventListener('storage',refresh);},[refresh]);
 const save=useCallback((draft:SaleDraft)=>{
  try{
   const previous=read(draft.entry.id);
   if(previous&&JSON.stringify(previous.draft)===JSON.stringify(draft)){revision.current[draft.entry.id]=previous.revision;return true;}
   if(previous&&previous.revision!==revision.current[draft.entry.id])throw Error('Esta venta en curso cambió en otra pestaña. Tu formulario sigue abierto: guardá una copia para conservar ambas versiones.');
   if(!hasSaleDraftContent(draft)){
    if(previous){localStorage.removeItem(prefix+draft.entry.id);delete revision.current[draft.entry.id];}
    setDraftError('');refresh();return true;
   }
   const row:StoredDraft={draft,revision:crypto.randomUUID(),updatedAt:new Date().toISOString()};
   localStorage.setItem(prefix+draft.entry.id,JSON.stringify(row));revision.current[draft.entry.id]=row.revision;setDraftError('');refresh();return true;
  }catch(error){setDraftError((error as Error).message||'No se pudo guardar el progreso. Conservá esta ventana abierta.');return false;}
 },[refresh]);
 const open=useCallback((id:string)=>{const row=read(id);if(row)revision.current[id]=row.revision;return row?.draft||null;},[]);
 const remove=useCallback((id:string)=>{try{const row=read(id);if(row&&revision.current[id]&&row.revision!==revision.current[id])throw Error('La venta cambió en otra pestaña. No se eliminó su progreso.');localStorage.removeItem(prefix+id);delete revision.current[id];refresh();return true;}catch(error){setDraftError((error as Error).message);return false;}},[refresh]);
 return {drafts,draftError,saveDraft:save,openDraft:open,removeDraft:remove};
}
