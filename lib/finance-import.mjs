import { defaultFinanceSettings,normalizeEntry } from './finance.mjs';
const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
// Solo aritmética. Nunca ejecuta JavaScript ni fórmulas de macros o vínculos externos.
export function arithmetic(formula){const raw=String(formula).replace(/^=/,'').replace(/\s/g,'');if(!raw||raw.length>3000||!/^[\d.+*/()\-]+$/.test(raw))throw new Error('La fórmula necesita un valor calculado guardado en Excel.');const tokens=raw.match(/\d+(?:\.\d+)?|[()+*/\-]/g);if(tokens.join('')!==raw||tokens.length>1000)throw new Error('Fórmula no admitida.');let i=0,depth=0;
 function atom(){if(++depth>50)throw new Error('Fórmula demasiado compleja.');let value;if(tokens[i]==='-'){i++;value=-atom();}else if(tokens[i]==='+'){i++;value=atom();}else if(tokens[i]==='('){i++;value=sum();if(tokens[i++]!==')')throw new Error('Paréntesis inválidos.');}else{const t=tokens[i++];if(!/^\d/.test(t||''))throw new Error('Número inválido.');value=Number(t);}depth--;return value;}
 function product(){let n=atom();while(tokens[i]==='*'||tokens[i]==='/'){const op=tokens[i++],b=atom();n=op==='*'?n*b:n/b;}return n;}
 function sum(){let n=product();while(tokens[i]==='+'||tokens[i]==='-'){const op=tokens[i++],b=product();n=op==='+'?n+b:n-b;}return n;}
 const n=sum();if(i!==tokens.length||!Number.isFinite(n))throw new Error('Fórmula inválida.');return n;
}
function numeric(cell,warnings,label,required=false){const v=cell.value;if(v===null||v===undefined||v==='')return required?null:0;if(typeof v==='number'){if(!Number.isFinite(v))throw new Error(`Importe inválido: ${label}.`);return v;}
 if(v&&typeof v==='object'&&('formula'in v||'sharedFormula'in v)){
  try{return arithmetic(cell.formula||v.formula);}catch{if(typeof v.result==='number'&&Number.isFinite(v.result)){warnings.push(`${label}: se usa el resultado guardado en el archivo; verificá que esté actualizado.`);return v.result;}throw new Error(`${label}: no tiene un resultado calculado. Abrí, recalculá y guardá el Excel antes de importarlo.`);}}
 if(typeof v==='string'&&/^\d+(\.\d+)?$/.test(v.trim()))return Number(v);throw new Error(`${label}: la celda no contiene un importe numérico.`);
}
function cellText(cell){const v=cell.value;if(typeof v==='string')return v;if(v?.richText)return v.richText.map(p=>p.text).join('');return '';}
function centsFrom(n,label){const cents=Math.round(n*100);if(!Number.isSafeInteger(cents)||cents<0||cents>10000000000)throw new Error(`Importe fuera de rango en ${label}.`);return cents;}
function normalizeDate(v){if(v instanceof Date&&!Number.isNaN(v.getTime()))return v.toISOString().slice(0,10);if(typeof v==='number'){return new Date(Date.UTC(1899,11,30)+Math.round(v)*86400000).toISOString().slice(0,10);}if(typeof v==='string'){if(/^\d{4}-\d{2}-\d{2}$/.test(v))return v;const m=v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);if(m)return `${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;}return null;}
export function parseFinanceWorkbook(workbook,{year,summaryBasis='net',source='Planilla.xlsx'}={}){
 if(!Number.isInteger(year)||year<2020||year>2100)throw new Error('Elegí el año real de los importes.');
 const payload={entries:[],monthlySales:{},settings:{...defaultFinanceSettings}},warnings=[];let kind='';
 const daily=workbook.worksheets.find(s=>norm(s.name)==='ventas diarias');
 if(daily){kind='sales';const rates=workbook.worksheets.find(s=>norm(s.name)==='comisiones');if(!rates)throw new Error('Falta la hoja Comisiones del registro diario.');for(const [key,row]of [['qrBps',3],['debitBps',4],['creditFirstBps',5],['creditSecondBps',6]]){const n=numeric(rates.getCell(row,2),warnings,`Comisiones!B${row}`,true);if(n===null||n<0||n>1)throw new Error(`Revisá Comisiones!B${row}.`);payload.settings[key]=Math.round(n*10000);}
  if(daily.rowCount>1000)throw new Error('El registro admite hasta 1000 filas.');
  for(let r=2;r<=daily.rowCount;r++){
    if(/^total(?:es)?$/i.test(cellText(daily.getCell(r,1)).trim()))break;
    const date=normalizeDate(daily.getCell(r,1).value);const values=[2,3,4,5].map(c=>numeric(daily.getCell(r,c),warnings,`Ventas diarias!${String.fromCharCode(c+64)}${r}`));
    if(!date){if(values.some(v=>v!==0))throw new Error(`Ventas diarias, fila ${r}: hay importes sin una fecha válida.`);continue;}
    if(!date.startsWith(String(year)+'-')){warnings.push(`Se omite ${date}, que no pertenece a ${year}.`);continue;}
    if(!values.some(n=>n!==0))continue;
    const methods=['cash_transfer','qr','debit','credit'];const payments=values.map((value,i)=>({method:methods[i],grossCents:centsFrom(value,`fila ${r}`)}));
    const entry=normalizeEntry({id:`excel-${r}`,date,kind:'sale',saleScope:'daily',precision:'day',title:'Ventas del día (Excel)',category:'Ventas',payments,sourceKey:`ventas-diarias:${date}`,source:`${source} · Ventas diarias, fila ${r}`,notes:'Total diario importado. No representa una venta individual.'},payload.settings,year);
    const expected=numeric(daily.getCell(r,11),[],`K${r}`,true);if(expected!==null&&Math.abs(Math.round(expected*100)-(entry.amountCents-entry.payments.reduce((n,p)=>n+p.feeCents,0)))>1)warnings.push(`${date}: el neto de Excel difiere del cálculo por comisiones. Revisar.`);
    payload.entries.push(entry);
  }
 }else{
  const expenses=workbook.worksheets.find(s=>norm(s.name)==='gastos'),income=workbook.worksheets.find(s=>norm(s.name)==='ingresos');if(!expenses||!income)throw new Error('Formato no reconocido. Elegí Registro diario de ventas o Presupuesto mensual/anual.');kind='budget';
  for(const sheet of [expenses,income]){
    if(sheet.rowCount>300)throw new Error('El presupuesto admite hasta 300 filas por hoja.');let group='Otros gastos';
    for(let r=3;r<=sheet.rowCount;r++){
      const label=cellText(sheet.getCell(r,3)).trim(),groupName=cellText(sheet.getCell(r,1)).trim();if(groupName)group=groupName;
      if(!label||/^total|^promedio/i.test(label))continue;
      for(let col=4;col<=15;col++){
        const raw=numeric(sheet.getCell(r,col),warnings,`${sheet.name}!${String.fromCharCode(col+64)}${r}`);if(raw===0)continue;const amountCents=centsFrom(raw,`${sheet.name}, fila ${r}`),month=`${year}-${String(col-3).padStart(2,'0')}`;
        if(sheet===income){const previous=payload.monthlySales[month]?.amountCents||0;payload.monthlySales[month]={amountCents:previous+amountCents,basis:summaryBasis==='gross'?'gross':'net',source:`${source} · Ingresos (${year})`};}
        else{let category=group;if(/sueldo/i.test(label))category='Sueldos';else if(/alquiler/i.test(label))category='Alquiler';else if(/luz|internet|alarma|seguro/i.test(label))category='Servicios';else if(/transporte/i.test(label))category='Transporte';else if(/feria/i.test(label))category='Feria';else if(/arreglo/i.test(label))category='Mantenimiento';else if(/proveedor/i.test(label))category='Mercadería';
          payload.entries.push({id:`expense-${r}-${col}`,kind:'expense',precision:'month',date:month+'-01',title:label,category,amountCents,payments:[],notes:'Dato mensual: el Excel no indica el día del gasto. La fecha no representa un pago realizado el día 1.',sourceKey:`presupuesto-gasto:${month}:${r}`,source:`${source} · Gastos!${String.fromCharCode(col+64)}${r}`});}
      }
    }
  }
  warnings.push('Los gastos del presupuesto se conservan con precisión mensual. No se inventan fechas de pago.');
  warnings.push('Los ingresos semanales se guardan como referencia mensual; no se suman a las ventas diarias del mismo mes.');
 }
 const duplicate=new Set();for(const e of payload.entries){if(duplicate.has(e.sourceKey))throw new Error(`Se repite una fecha o fila: ${e.sourceKey}. Revisá el archivo.`);duplicate.add(e.sourceKey);}
 return {kind,payload,warnings:[...new Set(warnings)],year,source};
}
export async function readFinanceFile(file,options){if(file.size>5*1024*1024)throw new Error('El Excel debe pesar menos de 5 MB.');const excelModule=await import('exceljs');const ExcelJS=excelModule.default||excelModule;const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(await file.arrayBuffer());return parseFinanceWorkbook(workbook,{...options,source:file.name});}
