import test from 'node:test';
import assert from 'node:assert/strict';
import {cashChange} from '../lib/cash-change.mjs';

test('el vuelto se calcula sobre el efectivo de la venta, sin aumentar el importe cobrado',()=>{
 const result=cashChange('8.000','10.000');assert.equal(result.status,'change');assert.equal(result.dueCents,800000);assert.equal(result.receivedCents,1000000);assert.equal(result.changeCents,200000);
});
test('acepta pesos argentinos con centavos y devuelve la diferencia exacta',()=>{
 const result=cashChange('$ 1.234,56','2.000,00');assert.equal(result.status,'change');assert.equal(result.changeCents,76544);
 assert.equal(cashChange('0,10','0,30').changeCents,20);assert.equal(cashChange('999,99','1.000,00').changeCents,1);
});
test('el pago exacto muestra cero y los importes insuficientes muestran faltante, sin vuelto negativo',()=>{
 const exact=cashChange('1250,50','1.250,50');assert.equal(exact.status,'exact');assert.equal(exact.changeCents,0);
 const short=cashChange('8000','7500');assert.equal(short.status,'short');assert.equal(short.missingCents,50000);assert.equal(short.changeCents,0);
 const zero=cashChange('8000','0');assert.equal(zero.status,'short');assert.equal(zero.missingCents,800000);
});
test('un campo recibido vacío se mantiene opcional y las entradas incompletas no arrojan errores',()=>{
 for(const value of ['',null,undefined,'   '])assert.equal(cashChange('1000',value).status,'empty');
 for(const value of ['hola','-1','1,2,3','1.000,001','100000001'])assert.equal(cashChange('1000',value).status,'invalid');
});
test('no inventa un vuelto hasta que se indique cuánto de la venta se cobra en efectivo',()=>{
 for(const due of ['',null,undefined,'0','-100','incompleto'])assert.equal(cashChange(due,'5000').status,'need-due');
});
test('en pagos combinados descuenta solo la parte de efectivo y se actualiza al cambiarla',()=>{
 const total='10000',cash='3000',received='5000';assert.equal(cashChange(cash,received).changeCents,200000);assert.equal(cashChange(total,received).status,'short');
 assert.equal(cashChange('2500',received).changeCents,250000);assert.equal(cashChange('2000',received).changeCents,300000);
});
test('respeta el importe final descontado y los límites monetarios del sistema',()=>{
 assert.equal(cashChange('9000','10000').changeCents,100000);
 const max=cashChange('0,01','100.000.000');assert.equal(max.changeCents,9999999999);assert.equal(cashChange('100.000.000','100.000.000').status,'exact');
});
