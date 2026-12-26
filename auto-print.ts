import {api} from './api';
import type {FinanceEntry} from './finance-types';
export async function queueAutomaticTicket(entry:Pick<FinanceEntry,'id'|'date'>,generation:string,kind:'receipt'|'invoice'='receipt'){
 const result=await api('admin/printing',{method:'POST',body:JSON.stringify({action:'enqueue',saleId:entry.id,year:Number(entry.date.slice(0,4)),generation,kind})});
 return result.queued?(result.connected===false?'Ticket en cola; se imprimirá cuando la PC del local se conecte.':'Ticket enviado a la PC del local.') :'';
}
