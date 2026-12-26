import {applySaleStock} from './stock.mjs';
/** El fiado entregado consume stock al crearse; cobrarlo no vuelve a consumirlo. */
export function applyAccountStock(catalog,current,next,command){
 const account=next.accounts.find(a=>a.id===(command.entry?.id||command.id));
 if(!account?.detail)throw Error('Falta el detalle del fiado para actualizar sus existencias.');
 const previous=current.accounts?.find(a=>a.id===account.id),oldDetail=previous?.detail||current.entries.find(e=>e.id===previous?.saleId&&e.credit);
 const before={entries:oldDetail?[{...oldDetail,id:account.id,voided:previous.status==='void'}]:[]};
 const entry={...account.detail,id:account.id,kind:'sale',voided:account.status==='void'};
 const plan=applySaleStock(catalog,before,{entries:[entry]},{action:command.action==='voidAccount'?'voidEntry':'saveEntry',id:account.id,entry});
 account.detail={...account.detail,stockEffects:entry.stockEffects||[]};return plan;
}
