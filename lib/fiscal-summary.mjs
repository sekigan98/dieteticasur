import {dateRange,monthBounds,weekRange} from './date-period.mjs';

export function fiscalSummaryPeriod(mode,values){
 if(mode==='week')return weekRange(values.week);
 if(mode==='month'){
  if(!/^(?:20\d{2}|2100)-(?:0[1-9]|1[0-2])$/.test(values.month))throw Error('Elegí un mes válido.');
  const bounds=monthBounds(values.month);return dateRange(bounds.from,bounds.to);
 }
 if(mode==='year'){
  if(!/^\d{4}$/.test(values.year)||Number(values.year)<2020||Number(values.year)>2100)throw Error('Elegí un año entre 2020 y 2100.');
  return dateRange(values.year+'-01-01',values.year+'-12-31');
 }
 if(mode==='range')return dateRange(values.from,values.to);
 throw Error('Elegí un período válido.');
}

/** Uses issue dates and confirmed production invoices, independently of sales and collections. */
export function fiscalBillingSummary(records,range){
 const {from,to}=dateRange(range.from,range.to),seen=new Map();let totalCents=0;
 const invalid=()=>{throw Error('Hay una factura confirmada con datos incompletos o inconsistentes. Revisá el historial antes de usar el total.');};
 for(const invoice of records){
  if(!invoice)invalid();
  if(invoice.status!=='authorized'||invoice.environment!=='production')continue;
  try{dateRange(invoice.date,invoice.date);}catch{invalid();}
  if(invoice.date<from||invoice.date>to)continue;
  if(!Number.isSafeInteger(invoice.totalCents)||invoice.totalCents<0||!/^\d{14}$/.test(invoice.cae||'')||!/^\d{11}$/.test(invoice.issuer?.cuit||'')||!Number.isInteger(invoice.issuer?.pointOfSale)||invoice.issuer.pointOfSale<1||invoice.issuer.pointOfSale>99999||invoice.type!==11||!Number.isInteger(invoice.number)||invoice.number<1||invoice.number>99999999)invalid();
  // A recovery or repeated index entry must never add the same fiscal number twice.
  const identity=[invoice.issuer.cuit,invoice.issuer.pointOfSale,invoice.type,invoice.number].join('/'),previous=seen.get(identity);
  if(previous){if(previous.totalCents!==invoice.totalCents||previous.date!==invoice.date||previous.cae!==invoice.cae)invalid();continue;}
  seen.set(identity,invoice);totalCents+=invoice.totalCents;if(!Number.isSafeInteger(totalCents))invalid();
 }
 return {from,to,totalCents,invoiceCount:seen.size,environment:'production',status:'authorized',currency:'ARS'};
}
