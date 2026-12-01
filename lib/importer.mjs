import { productCategories,cleanCategories } from './product-options.mjs';
import { normalizeName, toCents } from './catalog.mjs';
const headings = {
 'frutos secos': ['Frutos secos','weight'], 'granolas': ['Granolas','weight'], 'condimentos':['Condimentos','weight'], 'semillas':['Semillas','weight'], 'cereales':['Cereales','weight'], 'legumbres':['Legumbres','weight'], 'aceites y mas':['Aceites y más','unit'], 'harinas, azucares y mas':['Harinas y azúcares','weight'], 'harinas, azucares y mas (sin gluten)':['Harinas sin gluten','unit'], 'yuyos':['Yuyos e infusiones','weight'], 'te saint gottard (20 saquitos)':['Té Saint Gottard','unit'], 'tisanas saint gottard (20 saquitos)':['Tisanas Saint Gottard','unit'], 'otros':['Almacén','unit'], 'bebidas':['Bebidas','unit'], 'panacity':['Panificados','unit'], 'alfajores':['Alfajores','unit'], 'dona lucy':['Dona Lucy','unit'], 'barritas':['Barritas','unit'], 'snaks':['Snacks','unit'], 'galletitas':['Galletitas','unit'], 'sin azucar':['Galletitas sin azúcar','unit'], 'galletitas sin gluten':['Galletitas sin gluten','unit'], 'mermeladas':['Mermeladas','unit'], 'endulzantes':['Endulzantes','unit'], 'chocolates':['Chocolates','unit'], 'conservas':['Conservas','unit'], 'kit vivir':['Kit Vivir','unit'], 'cuidado personal (cosmetica natural)':['Cuidado personal','unit'],
};
export function parsePriceList(text, defaultBase = 100) {
  let category = 'Almacén', basis = 'weight';
  const rows = [], skipped = [], seen = new Set();
  for (const raw of text.split(/[\r\n\f]+/)) {
    const line = raw.trim(); if (!line) continue;
    const head = normalizeName(line.replace(/precio (?:por \d+ gramos|unitario)/ig, '').trim());
    if (headings[head]) { [category,basis] = headings[head]; continue; }
    if (/precio (por|unitario)/i.test(line) && !line.includes('$')) continue;
    const match = line.match(/^(.*?)\s*(?:\.{2,}[,\s.]*|\s{2,}|[;|])\s*(\$\s*[\d.,]+)(.*)$/) || line.match(/^(.*?)\s+(\$\s*[\d.,]+)(.*)$/);
    if (!match) { if (/\.{3,}|sin stock|consultar|\$\s*-/.test(line.toLowerCase())) skipped.push(line); continue; }
    let name = match[1].replace(/\.+$/g,'').replace(/¡NUEVO!/g,'').trim().replace(/\s+/g,' ');
    if (name.length < 2 || name.length > 120) { skipped.push(line); continue; }
    let priceCents; try {priceCents = toCents(match[2]);} catch {skipped.push(line);continue;}
    const suffix = match[3].trim();
    let rowBasis = basis, baseGrams = defaultBase, note = '';
    if (/\$/.test(suffix)) note = 'Hay más de un precio o una promoción en la fila. Se tomó el primer importe; revisar.';
    if (/unidad|un\.|c\s*\/\s*u/i.test(suffix)) {rowBasis = 'unit';}
    else if (/\b(cc|ml|lt|litro)/i.test(suffix.replace(/\d/g,' '))) {rowBasis = 'unit'; name += ` ${suffix}`;}
    else if (/1\s*\/\s*4/.test(suffix)) {rowBasis = 'weight'; baseGrams=250;}
    else if (/1\s*\/\s*2/.test(suffix)) {rowBasis = 'weight'; baseGrams=500;}
    else {
      const weight = suffix.match(/(\d+(?:[.,]\d+)?)\s*(kg|gr(?:amos)?|g)\b/i);
      if(weight) {rowBasis = 'weight'; baseGrams = Number(weight[1].replace(',','.')) * (/kg/i.test(weight[2])?1000:1); if(basis==='unit') note = 'La sección dice precio unitario y la fila indica peso. Revisar si se vende por paquete.';}
      else if (basis==='weight') note = `Base de la sección: ${defaultBase} g. Verificar con el PDF.`;
    }
    if (category==='Endulzantes' && /^(Eritritol|Stevia en polvo)/i.test(name)) { note = 'El PDF no aclara la presentación. Confirmar antes de publicar.'; }
    if (category === 'Chocolates' && !/c\s*\/\s*u/i.test(suffix)) note = 'El PDF dice precio unitario sin indicar presentación. Confirmar si es por peso o por paquete.';
    if (/^Sal ahumada/i.test(name) && baseGrams === 450) note = 'Confirmar si corresponde a venta por peso o a un frasco de 450 g.';
    const key = `${normalizeName(name)}|${rowBasis}|${rowBasis==='weight'?baseGrams:1}`;
    if(seen.has(key)) {skipped.push(`Duplicado: ${line}`);continue;} seen.add(key);
    rows.push({ id:`prod-${rows.length+1}`,name,category,description:'',priceCents,basis:rowBasis,baseGrams,min:rowBasis==='weight'?50:1,step:rowBasis==='weight'?50:1,active:true,featured:false,image:'',source:line,reviewNote:note });
  }
  return {rows, skipped};
}
export function mergeProducts(existing, incoming) {
  const products = existing.map(p=>({...p})); let added=0,updated=0,variantSkipped=0;
  for (const row of incoming) {
    const key=normalizeName(row.name);
    const index=products.findIndex(p=>normalizeName(p.name)===key && p.basis===row.basis && (p.basis==='unit' || p.baseGrams===row.baseGrams));
    if(index >= 0) {if(products[index].variants?.length){variantSkipped++;continue;}const categories=cleanCategories([...productCategories(products[index]),row.category]);products[index]={...products[index], priceCents:row.priceCents,category:categories[0],categories};updated++;}
    else {const {source,reviewNote,...product}=row; void source;void reviewNote; products.push({...product,id:`p-${globalThis.crypto.randomUUID()}`});added++;}
  }
  return {products,added,updated,variantSkipped};
}
