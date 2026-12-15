import {entryTotals,monthReport} from './finance.mjs';
import {dateRange,rangeYears,monthBounds,fullMonthInRange} from './date-period.mjs';

/** Meses completos usan su fuente contable; los parciales sólo movimientos con fecha. */
export function financeRangeReport(states,from,to){
 const range=dateRange(from,to),parts=[];let undatedExpenseCents=0,undatedIncomeCents=0,usesMonthlySummary=false;
 if(rangeYears(range).some(year=>!states.some(state=>state.year===year)))throw Error('Faltan cargar años de este período. Actualizá los datos antes de consultar su total.');
 for(const state of states){for(let number=1;number<=12;number++){
  const month=`${state.year}-${String(number).padStart(2,'0')}`,bounds=monthBounds(month);
  if(bounds.from>to||bounds.to<from)continue;
  if(fullMonthInRange(month,range)){parts.push(monthReport(state,number));continue;}
  const active=state.entries.filter(entry=>!entry.voided&&entry.date.startsWith(month)),entries=active.filter(entry=>entry.precision!=='month'&&entry.date>=from&&entry.date<=to);
  const sums={month,source:'daily',grossCents:0,feeCents:0,netCents:0,expenseCents:0,balanceCents:0,budgetCents:0,entryCount:entries.length};
  for(const entry of entries){const totals=entryTotals(entry);if(entry.kind==='expense')sums.expenseCents+=entry.amountCents;else {sums.netCents+=totals.netCents;if(entry.kind==='sale'){sums.grossCents+=totals.grossCents;sums.feeCents+=totals.feeCents;}}}
  sums.balanceCents=sums.netCents-sums.expenseCents;parts.push(sums);
  for(const entry of active.filter(entry=>entry.precision==='month')){if(entry.kind==='expense')undatedExpenseCents+=entry.amountCents;else undatedIncomeCents+=entryTotals(entry).netCents;}
  usesMonthlySummary ||=state.monthSources[month]==='summary'&&!!state.monthlySales[month];
 }}
 const sum=key=>parts.some(part=>part[key]===null)?null:parts.reduce((total,part)=>total+part[key],0);
 return {from,to,months:parts,grossCents:sum('grossCents'),feeCents:sum('feeCents'),netCents:sum('netCents'),expenseCents:sum('expenseCents'),balanceCents:sum('balanceCents'),budgetCents:sum('budgetCents'),openingCents:0,entryCount:parts.reduce((total,part)=>total+part.entryCount,0),undatedExpenseCents,undatedIncomeCents,usesMonthlySummary};
}
