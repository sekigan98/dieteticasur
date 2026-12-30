import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultSettings} from '../lib/catalog.mjs';
import {jsonLdText,localBusinessData,localMapUrl,profileDescription,publicContact} from '../lib/local-presence.mjs';

test('los datos públicos de Google siguen el contacto guardado sin exponer campos privados',()=>{
  const settings={...defaultSettings,whatsapp:'5492231234567',address:'Calle de prueba 22, Mar del Plata',hours:'Horario especial a confirmar',socials:{instagram:'sur_prueba'},adminPassword:'no-publicar',customers:[{name:'Privado'}]};
  const data=localBusinessData(settings);
  assert.equal(data.telephone,'+5492231234567');
  assert.equal(data.address.streetAddress,'Calle de prueba 22');
  assert.deepEqual(data.sameAs,['https://www.instagram.com/sur_prueba/']);
  assert.equal(new URL(data.hasMap).searchParams.get('query'),settings.address);
  const serialized=jsonLdText(data);
  for(const text of ['no-publicar','Privado','customers','aggregateRating','offers','openingHours'])assert.equal(serialized.includes(text),false);
});

test('el JSON-LD no permite cerrar el script desde una dirección o un nombre importado',()=>{
  const data=localBusinessData({...defaultSettings,address:'Calle </script><script>alert(1)</script>, Mar del Plata'});
  const text=jsonLdText(data);
  assert.equal(text.includes('<'),false);
  assert.deepEqual(JSON.parse(text),data);
});

test('la consulta a Maps conserva la dirección completa y queda dentro de Google',()=>{
  const url=new URL(localMapUrl({...defaultSettings,address:'Talcahuano 1046 & local 2'}));
  assert.equal(url.origin,'https://www.google.com');
  assert.equal(url.searchParams.get('api'),'1');
  assert.equal(url.searchParams.get('query'),'Talcahuano 1046 & local 2, Mar del Plata');
  assert.equal(publicContact({...defaultSettings,whatsapp:'javascript:alert(1)'}).telephone,'');
});

test('la descripción para la ficha usa la dirección actual y no incluye promociones ni enlaces',()=>{
  const text=profileDescription({...defaultSettings,address:'Talcahuano 1046, Mar del Plata'});
  assert.ok(text.includes('Talcahuano 1046, Mar del Plata'));
  assert.ok(text.length<=750);
  assert.equal(/https?:|%|\$/i.test(text),false);
});
