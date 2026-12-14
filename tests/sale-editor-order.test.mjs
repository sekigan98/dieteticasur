import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeSaleItems,saleItemsForEditor,saleItemsTotal} from '../lib/sales.mjs';
import {optionKey} from '../lib/product-options.mjs';
import {receiptData} from '../lib/receipt.mjs';
import {anonymousConsumerFinal,buildFiscalDraft} from '../lib/fiscal.mjs';
import {scanSaleItems} from '../lib/sale-scanner.mjs';

const products=[
  {id:'almendra',name:'Almendras',category:'Frutos secos',basis:'weight',baseGrams:100,priceCents:200000,active:true,barcode:'111111'},
  {id:'galleta',name:'Galletas',category:'Snacks',basis:'unit',baseGrams:100,priceCents:100000,active:true,barcode:'222222'}
];
const items=()=>normalizeSaleItems([{productId:'almendra',quantity:200},{productId:'galleta',quantity:1}],products);
test('la edición presenta lo último primero sin invertir el ticket ni la factura',()=>{
  const canonical=items(),before=structuredClone(canonical);
  assert.deepEqual(saleItemsForEditor(canonical).map(item=>item.productId),['galleta','almendra']);
  const entry={id:'sale-order',kind:'sale',date:'2026-12-14',precision:'day',items:canonical,amountCents:saleItemsTotal(canonical),payments:[]};
  assert.deepEqual(receiptData(entry).lines.map(line=>line.name),['Almendras','Galletas']);
  assert.deepEqual(buildFiscalDraft(entry,anonymousConsumerFinal(),{}).lines.map(line=>line.name),['Almendras','Galletas']);
  assert.deepEqual(canonical,before);
});
test('volver a escanear un producto lo acerca al inicio del editor y conserva su posición guardada',()=>{
  const canonical=scanSaleItems(products,items(),'111111');
  assert.equal(canonical[0].quantity,300);
  assert.deepEqual(saleItemsForEditor(canonical,[optionKey('almendra')]).map(item=>item.productId),['almendra','galleta']);
  assert.deepEqual(canonical.map(item=>item.productId),['almendra','galleta']);
});
test('la prioridad distingue variantes e importes manuales y tolera claves retiradas de la venta',()=>{
  const canonical=[{productId:'snack',variantId:'salado'},{productId:'snack',variantId:'dulce'},{productId:'manual-ajuste'}];
  const keys=[optionKey('no-existe'),optionKey('snack','salado'),optionKey('snack','salado'),optionKey('manual-ajuste')];
  assert.deepEqual(saleItemsForEditor(canonical,keys),[canonical[0],canonical[2],canonical[1]]);
  assert.deepEqual(saleItemsForEditor([]),[]);
});
