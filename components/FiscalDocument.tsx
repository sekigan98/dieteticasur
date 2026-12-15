'use client';
import {useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import {money} from '../lib/catalog.mjs';
import {invoiceLabel} from '../lib/fiscal.mjs';
import {buildFiscalPdf} from '../lib/fiscal-pdf.mjs';
import type {FiscalInvoice} from '../lib/fiscal-types';
import ThermalInvoice from './ThermalInvoice';
import {usePrinter} from './PrinterSettings';

export function FiscalSuccessNotice({invoice}:{invoice:FiscalInvoice}){
 const [visible,setVisible]=useState(true);
 useEffect(()=>{const timer=setTimeout(()=>setVisible(false),5000);return()=>clearTimeout(timer);},[]);
 return visible&&invoice.status==='authorized'?createPortal(<div className="fiscal-success-toast" role="status"><span aria-hidden="true">✓</span><div><strong>{invoice.environment==='production'?'Se facturó correctamente':'Factura de prueba generada correctamente'}</strong><small>Factura C {invoiceLabel(invoice)}</small></div><button type="button" aria-label="Cerrar aviso de facturación" onClick={()=>setVisible(false)}>×</button></div>,document.body):null;
}

export function FiscalPdfActions({invoice,compact=false}:{invoice:FiscalInvoice;compact?:boolean}){
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 async function prepareDocument(open=false){
  const popup=open?window.open('about:blank','_blank'):null;if(popup)popup.opener=null;
  setBusy(true);setError('');setNotice('');
  try{
   const response=await fetch('/logo-comprobante.png'),logo=response.ok?new Uint8Array(await response.arrayBuffer()):undefined;
   const bytes=await buildFiscalPdf(invoice,logo),blob=new Blob([Uint8Array.from(bytes)],{type:'application/pdf'}),url=URL.createObjectURL(blob);
   if(open&&popup)popup.location.href=url;
   else{const a=document.createElement('a');a.href=url;a.download=`Factura_C_${invoiceLabel(invoice)}${invoice.environment==='homologation'?'_PRUEBA':''}.pdf`;a.click();if(open)setNotice('PDF descargado. Abrilo para imprimirlo.');}
   setTimeout(()=>URL.revokeObjectURL(url),60000);
  }catch(e){popup?.close();setError((e as Error).message);}finally{setBusy(false);}
 }
 return <div className={compact?'fiscal-pdf-actions compact':'fiscal-pdf-actions'}><div><button type="button" className="button outline" disabled={busy||invoice.status!=='authorized'} onClick={()=>void prepareDocument()}>{busy?'Preparando…':compact?'PDF':'Descargar factura PDF'}</button><button type="button" className="button outline" disabled={busy||invoice.status!=='authorized'} onClick={()=>void prepareDocument(true)}>Imprimir PDF</button></div>{error&&<p className="field-error" role="alert">{error}</p>}{notice&&<p className="small-note" role="status">{notice}</p>}</div>;
}

export default function FiscalDocument({invoice}:{invoice:FiscalInvoice}){
 const [ticket,setTicket]=useState(false),printer=usePrinter('dietetica-sur');
 return <div className="fiscal-document">
  {invoice.environment==='homologation'&&<p className="warning-box"><strong>PRUEBA SIN VALIDEZ FISCAL</strong></p>}
  <div className="fiscal-document-summary"><span className="fiscal-authorized-icon" aria-hidden="true">✓</span><div><strong>Factura C {invoiceLabel(invoice)}</strong><p>{invoice.date.split('-').reverse().join('/')} · {invoice.buyer.name||'A CONSUMIDOR FINAL'}</p></div><strong>{money(invoice.totalCents)}</strong></div>
  <FiscalPdfActions invoice={invoice}/>
  <button type="button" className="button primary full" disabled={invoice.status!=='authorized'} onClick={()=>setTicket(true)}>{printer.settings.format==='a4'?'Ver e imprimir en A4':'Imprimir en ticketera'}</button>
  <details className="fiscal-document-details"><summary>Ver datos de autorización</summary><p>CAE: {invoice.cae} · Vencimiento: {invoice.caeExpiresOn}</p><p>{invoice.buyer.documentType===99?'A CONSUMIDOR FINAL':`${invoice.buyer.documentType===80?'CUIT':'DNI'} ${invoice.buyer.document}`}</p>{invoice.observations?.map((note,index)=><p key={index}>{note}</p>)}</details>
  {ticket&&<ThermalInvoice invoice={invoice} format={printer.settings.format} onClose={()=>setTicket(false)}/>}
 </div>;
}
