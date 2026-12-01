import fs from 'node:fs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import {pdfItemsToLines} from '../lib/pdf-lines.mjs';
import {parsePriceList} from '../lib/importer.mjs';
const source=process.argv[2];if(!source)throw new Error('Uso: node scripts/check-pdf.mjs /ruta/lista.pdf');
const task=pdfjs.getDocument({data:new Uint8Array(fs.readFileSync(source)),useSystemFonts:true});
try{const doc=await task.promise,pages=[];for(let n=1;n<=doc.numPages;n++)pages.push(pdfItemsToLines((await(await doc.getPage(n)).getTextContent()).items));
const text=pages.join('\n\f\n'),parsed=parsePriceList(text);
const original=JSON.parse(fs.readFileSync('data/catalog-seed.json','utf8'));
const diff=parsed.rows.filter(p=>!original.products.some(o=>o.name===p.name&&o.priceCents===p.priceCents&&o.baseGrams===p.baseGrams&&o.basis===p.basis));
const missing=original.products.filter(p=>!parsed.rows.some(o=>o.name===p.name&&o.priceCents===p.priceCents&&o.baseGrams===p.baseGrams&&o.basis===p.basis));
console.log({pages:doc.numPages,products:parsed.rows.length,skipped:parsed.skipped.length,differences:diff.map(p=>p.name),missing:missing.map(p=>p.name)});
}finally{await task.destroy();}
