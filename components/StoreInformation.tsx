import type {Settings} from '../lib/types';
import {localMapUrl,publicContact} from '../lib/local-presence.mjs';
import {deliveryOptions} from '../lib/order-settings.mjs';
import {socialProfiles} from '../lib/socials.mjs';
import {Icon} from './Icon';

export default function StoreInformation({settings}:{settings:Settings}) {
  const contact=publicContact(settings);
  const pickups=deliveryOptions(settings).filter((option:{kind:string})=>option.kind==='pickup');
  return <>
    <section className="store-questions section" aria-labelledby="store-questions-title">
      <div><span className="eyebrow">ANTES DE PEDIR</span><h2 id="store-questions-title">Lo que necesitás saber.</h2><p>Tu compra a tu medida, desde el primer gramo.</p></div>
      <div className="store-question-list">
        <details><summary>¿Cómo se calcula el precio por gramos?</summary><p>En cada producto ves el precio de referencia y podés elegir la cantidad. Si el precio es por 100 g y pedís 400 g, se calcula cuatro veces ese valor. El importe de tu pedido se actualiza antes de enviarlo.</p></details>
        <details><summary>¿Cómo retiro mi pedido?</summary><p>{pickups.length?<>Al finalizar, elegí una de estas opciones: {pickups.map((option:{name:string})=>option.name).join(' o ')}. Coordinamos la preparación y el retiro por WhatsApp.</>:<>Al finalizar ves las opciones de entrega disponibles. Consultanos por WhatsApp para coordinar tu pedido.</>}</p></details>
        <details><summary>¿Enviar el pedido ya realiza el pago?</summary><p>No se cobra desde esta página. Armás tu pedido y lo enviás por WhatsApp para coordinarlo con nosotros. En el resumen ves el medio de pago elegido y las condiciones de la entrega; el costo de envío, si corresponde, se coordina aparte.</p></details>
      </div>
    </section>
    <section className="visit-section section" id="encontranos" aria-labelledby="visit-title">
      <div className="visit-photo" data-reveal><img src="/dietetica-sur-local-2026.webp" alt="Frente de Dietética Sur en Talcahuano 1046, Mar del Plata" loading="lazy" decoding="async" width="1080" height="1920"/><span>Tu dietética de barrio.</span></div>
      <div className="visit-copy" data-reveal>
        <span className="eyebrow">DIETÉTICA SUR · MAR DEL PLATA</span><h2 id="visit-title">Pasá por el local.<br/><em>Te esperamos.</em></h2>
        <p>Frutos secos, semillas, legumbres y mucho más para tu despensa. Si buscás un producto especial, escribinos.</p>
        <div className="store-contact-detail"><Icon name="pin"/><div><h3>Dónde estamos</h3><address>{contact.address}</address></div></div>
        {contact.hours&&<div className="store-contact-detail"><Icon name="calendar"/><div><h3>Horarios del local</h3><p className="store-hours">{contact.hours}</p></div></div>}
        <div className="store-visit-actions"><a className="button primary" href={localMapUrl(settings)} target="_blank" rel="noopener noreferrer">Cómo llegar <Icon name="arrow" size={18}/></a>{contact.whatsapp&&<a className="button outline" href={`https://wa.me/${contact.whatsapp}`} target="_blank" rel="noopener noreferrer">Consultar por WhatsApp <Icon name="whatsapp" size={18}/></a>}</div>
        <div className="store-social-links">{socialProfiles(settings.socials?settings:{...settings,socials:{instagram:'dieteticasur_mdp'}}).map((profile:{id:string;url:string;label:string;handle:string})=><a key={profile.id} href={profile.url} target="_blank" rel="noopener noreferrer">{profile.label} · @{profile.handle} <Icon name="external" size={14}/></a>)}</div>
      </div>
    </section>
  </>;
}
