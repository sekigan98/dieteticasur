import {normalizeName} from './catalog.mjs';
import {entryInPeriod} from './date-period.mjs';
import {sortEntriesNewestFirst} from './sales.mjs';

/** Filtros de la lista; no modifican las fuentes ni los totales contables. */
/** @param {any} state @param {{period?:string|{from:string,to:string},kind?:string,query?:string,showVoided?:boolean}} [options] */
export function filterFinanceMovements(state,{period='all',kind='all',query='',showVoided=false}={}){
  const needle=normalizeName(query);
  const states=Array.isArray(state)?state:[state];
  return sortEntriesNewestFirst(states.flatMap(source=>source.entries.filter(entry=>
    !entry.credit&&entryInPeriod(entry,source.year,period)&&
    (showVoided||!entry.voided)&&
    (kind==='all'||(kind==='income'?entry.kind==='sale'||entry.kind==='income':entry.kind===kind))&&
    normalizeName(`${entry.title} ${entry.category} ${entry.date}`).includes(needle)
  )));
}
