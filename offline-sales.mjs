const prefix='sur-offline-sale-v1:';
export const offlineQueuePrefix=prefix;
export function queuedSales(storage){const rows=[];for(let i=0;i<storage.length;i++){const k=storage.key(i);if(!k?.startsWith(prefix))continue;try{const row=JSON.parse(storage.getItem(k));if(row?.command?.action==='saveEntry'&&row.id===row.command.operationId&&row.command.entry?.id&&Number.isInteger(row.year))rows.push(row);}catch{}}return rows.sort((a,b)=>a.createdAt.localeCompare(b.createdAt));}
export function queueSale(storage,row){
 const entry=row.command?.entry;
 if(row.command?.action!=='saveEntry'||entry?.kind!=='sale'||entry.credit||entry.createdAt||entry.source||entry.saleScope==='daily'||row.command.baseEntry!==null)throw Error('Solo se pueden guardar ventas individuales nuevas sin conexión.');
 if(!/^[a-zA-Z0-9_-]{1,100}$/.test(row.id)||row.id!==row.command.operationId)throw Error('La operación no tiene una referencia de sincronización válida.');
 const key=prefix+row.id,previous=storage.getItem(key),serialized=JSON.stringify(row);
 if(previous&&JSON.parse(previous).command.operationId===row.id&&JSON.stringify(JSON.parse(previous).command)!==JSON.stringify(row.command))throw Error('La venta pendiente conserva otros datos. Revisala antes de cambiarla.');
 storage.setItem(key,serialized);if(storage.getItem(key)!==serialized)throw Error('No se pudo conservar la venta en este dispositivo.');return row;
}
export function updateQueuedSale(storage,row){storage.setItem(prefix+row.id,JSON.stringify(row));}
export function removeQueuedSale(storage,id){storage.removeItem(prefix+id);}
