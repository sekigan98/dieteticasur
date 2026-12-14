import test from 'node:test';
import assert from 'node:assert/strict';
import {filterFinanceMovements} from '../lib/finance-view.mjs';
import {emptyFinance,applyFinanceCommand,financeReport} from '../lib/finance.mjs';

function fixture(){
  let state=emptyFinance(2026);
  for(const entry of [
    {id:'sale',date:'2026-12-14',kind:'sale',title:'Venta del local',payments:[{method:'cash',grossCents:100000}]},
    {id:'income',date:'2026-12-14',kind:'income',title:'Aporte de caja',amountCents:25000},
    {id:'expense',date:'2026-12-14',kind:'expense',title:'Reposición de mercadería',amountCents:30000},
    {id:'other-day',date:'2026-12-13',kind:'sale',title:'Venta del domingo',payments:[{method:'cash',grossCents:40000}]},
    {id:'monthly',date:'2026-12-01',precision:'month',kind:'expense',title:'Gasto mensual importado',amountCents:5000},
    {id:'previous-month',date:'2026-11-30',kind:'expense',title:'Gasto de noviembre',amountCents:8000},
    {id:'voided',date:'2026-12-14',kind:'income',title:'Ingreso anulado',amountCents:9000}
  ])state=applyFinanceCommand(state,{action:'saveEntry',entry:{category:'Otros',...entry}},'2026-12-14T15:00:00Z');
  return applyFinanceCommand(state,{action:'voidEntry',id:'voided'});
}
const ids=entries=>entries.map(entry=>entry.id);

test('el filtro diario de ingresos reúne ventas y otros ingresos sin gastos ni anulados',()=>{
  const state=fixture();
  assert.deepEqual(ids(filterFinanceMovements(state,{period:'2026-12-14',kind:'income'})),['income','sale']);
  assert.deepEqual(ids(filterFinanceMovements(state,{period:'2026-12-14',kind:'expense'})),['expense']);
  assert.deepEqual(ids(filterFinanceMovements(state,{period:'2026-12-14'})),['expense','income','sale']);
});
test('mes y año conservan los gastos sin fecha exacta pero la vista diaria no los atribuye al día uno',()=>{
  const state=fixture();
  assert.deepEqual(ids(filterFinanceMovements(state,{period:'12',kind:'expense'})),['expense','monthly']);
  assert.deepEqual(ids(filterFinanceMovements(state,{period:'2026-12-01',kind:'expense'})),[]);
  assert.deepEqual(ids(filterFinanceMovements(state,{period:'all',kind:'expense'})),['expense','monthly','previous-month']);
  assert.deepEqual(ids(filterFinanceMovements(state,{period:'11',kind:'income'})),[]);
});
test('buscar y mostrar anulados se combinan con el tipo y el período sin alterar registros ni saldos',()=>{
  const state=fixture(),original=structuredClone(state),totals=financeReport(state,'12');
  assert.deepEqual(ids(filterFinanceMovements(state,{period:'12',kind:'expense',query:'reposicion'})),['expense']);
  assert.deepEqual(ids(filterFinanceMovements(state,{period:'12',kind:'income',showVoided:true,query:'anulado'})),['voided']);
  assert.deepEqual(ids(filterFinanceMovements(state,{period:'12',kind:'expense',showVoided:true,query:'anulado'})),[]);
  assert.deepEqual(state,original);assert.deepEqual(financeReport(state,'12'),totals);
});
