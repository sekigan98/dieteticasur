import test from 'node:test';import assert from 'node:assert/strict';
import {scannerKey,scannerEditable} from '../lib/scanner.mjs';
import {scanSaleItems} from '../lib/sale-scanner.mjs';
const p={id:'p',name:'Harina',category:'Harinas',basis:'weight',priceCents:100000,baseGrams:100,active:true,min:50,step:50,barcode:'00012345'};
test('a keyboard scanner burst preserves zeroes and Enter; ordinary typing and shortcuts do not open a sale',()=>{
 let state={text:'',last:0,start:0},time=100;
 for(const key of '00012345')state=scannerKey(state,{key},time+=8);
 assert.equal(scannerKey(state,{key:'Enter'},time+8).code,'00012345');
 state={text:'',last:0,start:0};for(const key of '00012345')state=scannerKey(state,{key},time+=150);
 assert.equal(scannerKey(state,{key:'Enter'},time+150).code,undefined);
 assert.equal(scannerKey(state,{key:'a',ctrlKey:true},time+1).text,'');
 assert.equal(scannerEditable({closest:s=>s.includes('input')?{}:null}),true);
});
test('scans accumulate units or base grams while preserving the current cart, manual lines and price snapshots',()=>{
 let items=scanSaleItems([p],[],'00012345');assert.equal(items[0].quantity,100);
 items=scanSaleItems([{...p,priceCents:999999}],items,'00012345');assert.equal(items[0].quantity,200);assert.equal(items[0].priceCents,100000);
 const before=structuredClone(items);assert.equal(scanSaleItems([p],items,'unknown'),null);assert.deepEqual(items,before);
 const eggs={...p,id:'eggs',name:'Huevos',basis:'unit',barcode:'',variants:[{id:'docena',name:'Docena',barcode:'00000012',basis:'unit',inheritPrice:true,priceCents:100000,active:true}]};
 items=scanSaleItems([p,eggs],items,'00000012');assert.equal(items.length,2);assert.equal(items[1].variantId,'docena');assert.equal(items[1].quantity,1);
});
