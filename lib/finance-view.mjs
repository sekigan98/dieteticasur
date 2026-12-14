import {normalizeName} from './catalog.mjs';
import {sortEntriesNewestFirst} from './sales.mjs';

/** Filtros de la lista; no modifican las fuentes ni los totales contables. */
export function filterFinanceMovements(state,{period='all',kind='all',query='',showVoided=false}={}){
  const needle=normalizeName(query);
  return sortEntriesNewestFirst(state.entries.filter(entry=>
    entry.date.startsWith(`${state.year}-`)&&
    (showVoided||!entry.voided)&&
    (period==='all'||(period.length===10?entry.date===period&&entry.precision!=='month':entry.date.slice(5,7)===period))&&
    (kind==='all'||(kind==='income'?entry.kind==='sale'||entry.kind==='income':entry.kind===kind))&&
    normalizeName(`${entry.title} ${entry.category} ${entry.date}`).includes(needle)
  ));
}
