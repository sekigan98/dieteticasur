import test from 'node:test';
import assert from 'node:assert/strict';
import {hasSaleDraftContent,saleDraftKind,saleDraftLabel} from '../lib/sale-drafts.mjs';

const blank=()=>({entry:{id:'new',kind:'sale',title:'Venta confirmada',items:[],amountCents:0,payments:[]},amount:'',payments:{cash:'0,00'},primaryMethod:'cash',operationId:''});

test('abrir una venta y elegir un medio de pago no crea un pendiente con importe cero',()=>{
  for(const value of ['', '0','0,00','$ 00.000,00','  ']){
    const draft={...blank(),amount:value};assert.equal(hasSaleDraftContent(draft),false);
  }
  assert.equal(hasSaleDraftContent({...blank(),entry:{...blank().entry,customer:'Cliente',notes:'Consultar'}}),false);
});
test('los productos, importes manuales y cobros ingresados conservan la venta en curso',()=>{
  assert.equal(saleDraftKind({...blank(),entry:{...blank().entry,items:[{productId:'almendra',quantity:200}]}}),'products');
  assert.equal(saleDraftKind({...blank(),entry:{...blank().entry,items:[{productId:'manual-extra',quantity:1}]}}),'products');
  assert.equal(saleDraftKind({...blank(),amount:'1.250,50'}),'amount');
  assert.equal(saleDraftKind({...blank(),payments:{transfer:'500'}}),'amount');
  assert.equal(saleDraftLabel({...blank(),amount:'12,'}),'Venta por importe');
});
test('un intento enviado conserva su recuperación y nunca se oculta como venta vacía',()=>{
  const draft={...blank(),operationId:'sent-once',operationPayload:'{"entry":{"amountCents":50000}}'};
  assert.equal(saleDraftKind(draft),'pending');
  assert.equal(saleDraftLabel(draft),'Confirmación por revisar');
  assert.equal(hasSaleDraftContent(draft),true);
});
test('vaciar los campos actuales no revive importes viejos de la entrada del borrador',()=>{
  const draft={...blank(),entry:{...blank().entry,amountCents:50000,payments:[{grossCents:50000}]}};
  assert.equal(hasSaleDraftContent(draft),false);
  assert.equal(hasSaleDraftContent({entry:draft.entry}),true);
});
