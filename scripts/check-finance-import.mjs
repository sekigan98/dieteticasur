import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import {parseFinanceWorkbook} from '../lib/finance-import.mjs';
import {emptyFinance,applyFinanceCommand,financeReport} from '../lib/finance.mjs';
const [yearText,...files]=process.argv.slice(2),year=Number(yearText);
if(!files.length||!Number.isInteger(year))throw new Error('Uso: node scripts/check-finance-import.mjs 2026 /ruta/registro.xlsx /ruta/presupuesto.xlsx');
let state=emptyFinance(year);
for(const file of files){const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(fs.readFileSync(file));const parsed=parseFinanceWorkbook(workbook,{year,source:path.basename(file)});state=applyFinanceCommand(state,{action:'import',payload:parsed.payload,preferDaily:parsed.kind==='sales',applyRates:parsed.kind==='sales'});console.log({archivo:path.basename(file),movimientos:parsed.payload.entries.length,resumenes:Object.keys(parsed.payload.monthlySales).length,avisos:parsed.warnings});}
console.log({anio:year,movimientosTotales:state.entries.length,fuentesMensuales:state.monthSources,mesesConDiferencias:financeReport(state,'all').months.filter(m=>m.reference&&m.source==='daily'&&Math.abs(m.referenceDifferenceCents||0)>1).map(m=>m.month)});
