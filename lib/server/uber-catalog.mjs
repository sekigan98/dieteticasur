import ExcelJS from 'exceljs';
import template from '../../data/uber-eats-template.json' with {type:'json'};
import {sellableOptions} from '../product-options.mjs';
import {readCatalog} from './store.mjs';
import {recoverStock} from './stock-transaction.mjs';
import {HttpError,requireAdmin} from './security.mjs';

const excelType='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function photoUrl(image,origin){
  if(!image)return null;
  try{
    const url=new URL(image,origin);
    if(['http:','https:'].includes(url.protocol)&&!url.username&&!url.password)return url.href;
  }catch{/* El enlace es opcional. */}
  return null;
}

function clearRows(sheet,first,last=sheet.rowCount){
  for(let index=first;index<=last;index++){
    sheet.getRow(index).eachCell(cell=>{cell.value=null;});
  }
}

export async function buildUberCatalog(catalog,origin,{noAlcohol=false}={}){
  const products=catalog.products.flatMap(sellableOptions);
  if(!products.length)throw new HttpError(400,'Activá al menos un producto antes de exportar el catálogo.');

  const book=new ExcelJS.Workbook();
  // La plantilla viaja en el paquete de la función, incluso si cambia el directorio de ejecución.
  await book.xlsx.load(Buffer.from(template.xlsx,'base64'));
  const regular=book.getWorksheet('Información del catalog');
  const weighted=book.getWorksheet('Artículos con peso variable');
  // El archivo de referencia trae ejemplos. Conservamos las instrucciones y los encabezados.
  clearRows(book.getWorksheet('Template_Search&Browse'),4);
  clearRows(book.getWorksheet('Personalizaciones'),3,9);
  clearRows(book.getWorksheet('Personalizaciones'),12);
  clearRows(book.getWorksheet('Horarios de la tienda'),3);
  clearRows(regular,4);
  clearRows(weighted,6);
  regular.removeTable('Table_1');
  weighted.removeTable('Table_4');

  let regularRow=4,weightRow=6;
  for(const product of products){
    const [category=product.category||'Almacén',subCategory='General']=product.categories||[];
    const barcode=/^(?:\d{8}|\d{12,14})$/.test(product.barcode||'')?product.barcode:null;
    const photo=photoUrl(product.image,origin);
    const available=product.stock?Math.floor(product.stock.available/product.stock.factor):Infinity;
    const inStock=available>=product.min;
    const perWeight=product.basis==='weight';
    const price=perWeight?Math.round(product.priceCents*1000/product.baseGrams)/100:product.priceCents/100;

    if(perWeight&&inStock){
      const maximum=product.min+Math.floor((Math.min(10000,available)-product.min)/product.step)*product.step;
      const initial=Math.min(maximum,product.min+Math.max(0,Math.ceil((product.baseGrams-product.min)/product.step))*product.step);
      const sku=product.variantId?`${product.id}:${product.variantId}`:product.id;
      const row=weighted.getRow(weightRow++);
      row.values=[barcode,sku,category,subCategory,product.name,photo,price,'WEIGHT','kg','WEIGHT','kg',product.min/1000,maximum/1000,product.step/1000,initial/1000];
      row.getCell('G').numFmt='0.00';
      continue;
    }

    // La hoja por peso carece de columna de stock. Los agotados figuran como tales en el catálogo general.
    const row=regular.getRow(regularRow++);
    row.values=[category,subCategory,perWeight?`${product.name} (por kg)`:product.name,price,noAlcohol?0:null,inStock?1:0,barcode,photo,product.description||null];
    row.getCell('D').numFmt='0.00';
  }
  regular.autoFilter=`A3:J${Math.max(3,regularRow-1)}`;
  regular.views=[{state:'frozen',ySplit:3}];
  weighted.views=[{state:'frozen',ySplit:5}];
  book.views=[{firstSheet:2,activeTab:regularRow>4?3:6,visibility:'visible'}];
  book.creator='Dietética Sur';
  book.title='Dietética Sur · Catálogo Uber Eats';
  return book.xlsx.writeBuffer();
}

export async function uberCatalogApi(req,services){
  requireAdmin(req);
  if(req.method!=='GET')throw new HttpError(405,'Método no permitido.');
  const url=new URL(req.url);
  await recoverStock(services.catalog,services.finance);
  const catalog=await readCatalog(services.catalog);
  const workbook=await buildUberCatalog(catalog,url.origin,{noAlcohol:url.searchParams.get('sinAlcohol')==='1'});
  return new Response(workbook,{headers:{
    'Content-Type':excelType,
    'Content-Disposition':'attachment; filename="Dietetica_Sur_Catalogo_Uber_Eats.xlsx"',
    'Cache-Control':'private, no-store',
    'X-Content-Type-Options':'nosniff',
  }});
}
