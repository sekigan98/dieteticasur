'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {api,ApiError} from '../lib/api';
import {queuedSales,queueSale,updateQueuedSale,removeQueuedSale} from '../lib/offline-sales.mjs';
import type {SaleDraft} from './useSaleDrafts';
import type {FinanceState} from '../lib/finance-types';
export type QueuedSale={id:string;year:number;createdAt:string;command:Record<string,unknown>&{entry:{id:string;customer?:string;payments:{grossCents:number}[]}};draft:SaleDraft;blocked?:boolean;error?:string};
export default function useOfflineSales(onSynced:(state:FinanceState,row:QueuedSale)=>void){
 const [rows,setRows]=useState<QueuedSale[]>([]),[online,setOnline]=useState(true),[syncing,setSyncing]=useState(false),[error,setError]=useState('');
 const callback=useRef(onSynced);callback.current=onSynced;const mutex=useRef(false);
 const refresh=useCallback(()=>{try{setRows(queuedSales(localStorage));}catch{setError('No se pudo leer la cola de ventas de este navegador.');}},[]);
 const drain=useCallback(async()=>{
  if(mutex.current||!navigator.onLine)return;mutex.current=true;setSyncing(true);
  const run=async()=>{for(const row of queuedSales(localStorage) as QueuedSale[]){if(row.blocked)continue;try{setError('');const next=await api(`admin/finance?year=${row.year}`,{method:'POST',body:JSON.stringify(row.command)});removeQueuedSale(localStorage,row.id);callback.current(next,row);}catch(e){if(e instanceof ApiError&&[401,403].includes(e.status||0)){setError(e.message);break;}if(e instanceof ApiError&&e.status&&e.status<500){updateQueuedSale(localStorage,{...row,blocked:true,error:e.message});}else break;}}};
  try{if(navigator.locks)await navigator.locks.request('sur-offline-sales-sync',run);else await run();}catch(e){setError((e as Error).message);}finally{mutex.current=false;setSyncing(false);refresh();}
 },[refresh]);
 useEffect(()=>{const connect=()=>{setOnline(navigator.onLine);if(navigator.onLine)void drain();};connect();refresh();window.addEventListener('online',connect);window.addEventListener('offline',connect);window.addEventListener('storage',refresh);const timer=setInterval(()=>void drain(),15000);return()=>{clearInterval(timer);window.removeEventListener('online',connect);window.removeEventListener('offline',connect);window.removeEventListener('storage',refresh);};},[drain,refresh]);
 function enqueue(row:QueuedSale){queueSale(localStorage,row);refresh();}
 async function recover(row:QueuedSale){
  const state=await api(`admin/finance?year=${row.year}`) as FinanceState;
  if(state.entries.some(e=>e.id===row.command.entry.id)){removeQueuedSale(localStorage,row.id);refresh();throw Error('La venta ya está registrada en Movimientos. No se generó otra venta.');}
  if(!row.blocked)throw Error('Esperá a confirmar la sincronización antes de editar esta venta.');
  removeQueuedSale(localStorage,row.id);refresh();return row.draft;
 }
 return{rows,online,syncing,error,drain,enqueue,recover};
}
