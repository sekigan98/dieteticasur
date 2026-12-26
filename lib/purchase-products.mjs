import {normalizeName} from './catalog.mjs';
import {stockInfo} from './stock.mjs';

// Una fila por depósito de stock: docena y maple con stock compartido se reciben por huevo.
export function purchaseOptions(products){
 return products.flatMap(p=>p.stockMode==='separate'?(p.variants||[]).filter(v=>v.active).map(v=>({p,v,s:stockInfo(p,v.id)})):[{p,s:stockInfo(p)}])
  .filter(o=>o.s&&(o.p.active||o.p.needsPrice))
  .sort((a,b)=>(a.p.name+' '+(a.v?.name||'')).localeCompare(b.p.name+' '+(b.v?.name||''),'es'));
}
export function searchPurchaseOptions(options,query){
 const words=normalizeName(query).split(' ').filter(Boolean);
 return words.length?options.filter(o=>words.every(word=>normalizeName(o.p.name+' '+(o.v?.name||'')).includes(word))):[];
}
