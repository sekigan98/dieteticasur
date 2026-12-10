import {stockInfo,reservedByPool} from './stock.mjs';
import {sellableLotQuantity} from './inventory.mjs';

// Las reservas apartan disponibilidad; las existencias físicas se descuentan al vender.
export function reservationFor(products,quote) {
 const effects=[];
 for(const line of quote.lines){
  const product=products.find(p=>p.id===line.id),info=stockInfo(product,line.variantId);
  if(info)effects.push({key:info.key,productId:product.id,variantId:line.variantId||'',factor:info.factor,unit:info.unit,basis:line.basis,quantity:line.quantity*info.factor});
 }
 return {effects};
}
export function guardReservations(reservations,products,pools,previousPools={}) {
 const totals=reservedByPool(reservations);
 for(const reservation of Object.values(reservations||{}))for(const effect of reservation.effects||[]){
  const p=products.find(p=>p.id===effect.productId),s=stockInfo(p,effect.variantId);
  const basis=effect.variantId?p?.variants?.find(v=>v.id===effect.variantId)?.basis:p?.basis;
  if(!s||s.key!==effect.key||s.unit!==effect.unit||s.factor!==effect.factor||basis!==effect.basis)throw Error('Hay pedidos con stock reservado. Confirmalos o rechazalos antes de eliminar el producto o cambiar su presentación y control de stock.');
 }
 for(const [key,held] of Object.entries(totals)){
  const pool=pools[key],previous=previousPools[key];
  if(!pool||pool.quantity<held)throw Error('Ese cambio deja menos existencias que las reservadas en pedidos pendientes. Liberá esas reservas o corregí el stock.');
  if(pool.lotTracking&&sellableLotQuantity(pool.lots)<Math.min(held,sellableLotQuantity(previous?.lots||[])))throw Error('Ese cambio reduce los lotes vigentes reservados. Revisá primero los pedidos pendientes.');
 }
}
