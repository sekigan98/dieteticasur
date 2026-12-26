import {amountCents} from './finance.mjs';

/** Auxiliar de mostrador: calcula en centavos y nunca modifica los medios de pago de la venta. */
export function cashChange(due,received){
 let dueCents;
 try{dueCents=amountCents(due);}catch{return{status:'need-due'};}
 if(dueCents<=0)return{status:'need-due'};
 if(!String(received??'').trim())return{status:'empty',dueCents};
 let receivedCents;
 try{receivedCents=amountCents(received);}catch{return{status:'invalid',dueCents};}
 const difference=receivedCents-dueCents;
 return{status:difference<0?'short':difference===0?'exact':'change',dueCents,receivedCents,changeCents:Math.max(0,difference),missingCents:Math.max(0,-difference)};
}
