import test from 'node:test';
import assert from 'node:assert/strict';
import {storefrontCatalog} from '../lib/storefront-view.mjs';
const initial={published:false,products:[{id:'demo'}],settings:{hours:'Demo'}};
test('un catálogo publicado vacío no recupera productos de demostración',()=>{
  const data={published:true,products:[],settings:{hours:'Horario actual'}};
  assert.equal(storefrontCatalog(data,initial),data);
  assert.deepEqual(storefrontCatalog(data,initial).products,[]);
});
test('un catálogo publicado conserva los productos reales, sin sustituirlos',()=>{
  const data={published:true,products:[{id:'real'}],settings:{hours:'Horario actual'}};
  assert.equal(storefrontCatalog(data,initial),data);
});
test('la vista de catálogo no publicado conserva la configuración guardada y usa solo productos ilustrativos',()=>{
  const data={published:false,products:[],settings:{hours:'Horario actual'}};
  assert.deepEqual(storefrontCatalog(data,initial),{...data,products:initial.products});
  assert.equal(data.products.length,0);
});
