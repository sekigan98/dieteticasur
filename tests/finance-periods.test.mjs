import test from 'node:test';
import assert from 'node:assert/strict';
import {dateRange,weekRange,shiftDate,rangeYears} from '../lib/date-period.mjs';
import {financeRangeReport} from '../lib/finance-range.mjs';
import {filterFinanceMovements} from '../lib/finance-view.mjs';
import {emptyFinance,financeReport,entryTotals} from '../lib/finance.mjs';
import {productSalesReport} from '../lib/sales.mjs';

const sale=(id,date,amountCents,feeCents=0)=>({id,date,precision:'day',kind:'sale',amountCents,title:id,category:'Ventas',payments:[{method:'cash',grossCents:amountCents,feeCents}],items:[{productId:'almendra',name:'Almendras',category:'Frutos secos',basis:'weight',quantity:100,totalCents:amountCents}]});
const expense=(id,date,amountCents,precision='day')=>({id,date,precision,kind:'expense',amountCents,title:id,category:'Gastos',payments:[]});
function twoYears(){const a=emptyFinance(2026),b=emptyFinance(2027);a.entries=[sale('outside-before','2026-12-27',100),sale('december','2026-12-28',10000,500),expense('dated','2026-12-31',2500),expense('monthly','2026-12-01',8000,'month')];b.entries=[sale('january','2027-01-01',20000,1000),{...expense('income','2027-01-03',4000),kind:'income'},{...expense('void','2027-01-02',9999),voided:true},sale('outside-after','2027-01-04',100)];return [a,b];}

test('semanas completas de lunes a domingo atraviesan mes y año con fechas de calendario',()=>{
 assert.deepEqual(weekRange('2027-01-01'),{from:'2026-12-28',to:'2027-01-03'});assert.deepEqual(weekRange('2027-01-03'),weekRange('2026-12-28'));
 assert.deepEqual(weekRange('2026-12-14'),{from:'2026-12-14',to:'2026-12-20'});assert.equal(shiftDate('2026-12-28',7),'2027-01-04');assert.deepEqual(rangeYears(weekRange('2027-01-01')),[2026,2027]);
 assert.throws(()=>dateRange('2026-02-29','2026-03-01'),/válida/);assert.throws(()=>dateRange('2026-12-20','2026-12-14'),/Desde/);assert.deepEqual(dateRange('2028-02-29','2028-02-29'),{from:'2028-02-29',to:'2028-02-29'});
});
test('resumen y movimientos de una semana entre años usan los mismos extremos inclusivos',()=>{
 const states=twoYears(),original=structuredClone(states),range=weekRange('2027-01-01'),report=financeRangeReport(states,range.from,range.to);
 assert.equal(report.grossCents,30000);assert.equal(report.feeCents,1500);assert.equal(report.netCents,32500);assert.equal(report.expenseCents,2500);assert.equal(report.balanceCents,30000);assert.equal(report.undatedExpenseCents,8000);assert.equal(report.entryCount,4);
 const entries=filterFinanceMovements(states,{period:range});assert.deepEqual(entries.map(entry=>entry.id),['income','january','dated','december']);
 assert.equal(entries.filter(entry=>entry.kind!=='expense').reduce((total,entry)=>total+entryTotals(entry).netCents,0),report.netCents);
 assert.deepEqual(filterFinanceMovements(states,{period:range,kind:'expense'}).map(entry=>entry.id),['dated']);assert.equal(filterFinanceMovements(states,{period:range,showVoided:true}).length,5);assert.deepEqual(states,original);
 assert.throws(()=>financeRangeReport([states[0]],range.from,range.to),/Faltan cargar años/);
});
test('un mes completo conserva su fuente histórica y sus gastos mensuales sin duplicar ventas',()=>{
 const state=emptyFinance(2026);state.entries=[sale('reference','2026-12-14',10000,500),expense('monthly','2026-12-01',8000,'month'),expense('daily','2026-12-20',2000)];state.monthSources['2026-12']='summary';state.monthlySales['2026-12']={amountCents:70000,basis:'net'};
 const report=financeRangeReport([state],'2026-12-01','2026-12-31'),monthly=financeReport(state,'12');assert.equal(report.netCents,monthly.netCents);assert.equal(report.netCents,70000);assert.equal(report.expenseCents,10000);assert.equal(report.balanceCents,60000);assert.equal(report.grossCents,null);assert.equal(report.feeCents,null);assert.equal(report.undatedExpenseCents,0);
 assert.deepEqual(filterFinanceMovements(state,{period:dateRange('2026-12-01','2026-12-31'),kind:'expense'}).map(entry=>entry.id),['daily','monthly']);
 const partial=financeRangeReport([state],'2026-12-10','2026-12-21');assert.equal(partial.netCents,9500);assert.equal(partial.expenseCents,2000);assert.equal(partial.undatedExpenseCents,8000);assert.equal(partial.usesMonthlySummary,true);
});
test('un rango con meses completos y parciales mezcla sus fuentes una sola vez',()=>{
 const [a,b]=twoYears();a.monthSources['2026-12']='summary';a.monthlySales['2026-12']={basis:'net',amountCents:70000};const report=financeRangeReport([a,b],'2026-12-01','2027-01-03');assert.equal(report.netCents,70000+19000+4000);assert.equal(report.expenseCents,10500);assert.equal(report.grossCents,null);assert.equal(report.usesMonthlySummary,false);
});
test('el ranking por semana reúne ambos años, conserva descuentos y excluye fuentes históricas',()=>{
 const states=twoYears(),range=weekRange('2027-01-01');states[1].entries.find(entry=>entry.id==='january').discount={amountCents:2000};states[1].entries.find(entry=>entry.id==='january').amountCents=18000;
 let report=productSalesReport(states,range);assert.equal(report.detailedSales,2);assert.equal(report.rows[0].quantity,200);assert.equal(report.revenueCents,28000);
 states[0].monthSources['2026-12']='summary';states[0].monthlySales['2026-12']={basis:'net',amountCents:70000};report=productSalesReport(states,range);assert.equal(report.detailedSales,1);assert.equal(report.referenceSales,1);assert.equal(report.summaryMonths,1);assert.equal(report.revenueCents,18000);
});
