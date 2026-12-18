import {headers} from 'next/headers';
import {notFound} from 'next/navigation';
import {hostStore,isPlatformHost} from '../lib/urls.mjs';
import TenantPage,{generateMetadata as tenantMetadata} from './tienda/[slug]/page';
import DomainPage,{generateMetadata as domainMetadata} from './dominio/page';
import AccountLink from '../components/AccountLink';
import HeroDesk from '../components/HeroDesk';
import StoreShowcase from '../components/StoreShowcase';
import MotionScope from '../components/MotionScope';
import Link from 'next/link';
import type {Shop} from '../lib/types';
import Brand from '../components/Brand';
import SiteHeader from '../components/SiteHeader';
import Icon from '../components/Icon';
import SiteFooter from '../components/SiteFooter';
import PricingPlans from '../components/PricingPlans';
import {themes,money,demoShop} from '../lib/shop.mjs';
function MiniStore({theme='mercado',large=false}:{theme?:string;large?:boolean}){const shop=demoShop(theme) as Shop;return <div className={`mini-store mini-${theme} ${large?'is-large':''}`}><div className="browser-bar"><span/><span/><span/><small>Tu marca, tu espacio.</small><Icon name="bag" size={14}/></div><div className="mini-shop-head"><strong>Tu logo</strong><span>Productos&nbsp;&nbsp; Nosotros&nbsp;&nbsp; <Icon name="bag" size={14}/></span></div><div className="mini-hero"><div><small>TU TIENDA ONLINE</small><h3>{shop.headline}</h3><span className="mini-cta">Ver productos <Icon name="arrow" size={8}/></span></div><img src={shop.products[0].image} alt=""/></div><div className="mini-products">{shop.products.slice(0,3).map((p,i)=><div key={p.id}><div className={'mini-photo tone-'+i}><img src={p.image} alt=""/></div><small>{p.name}</small><strong>{money(p.priceCents)}</strong></div>)}</div></div>;}
export async function generateMetadata(){
 const host=(await headers()).get('host'),slug=hostStore(host);
 if(slug)return tenantMetadata({params:Promise.resolve({slug})});
 if(!isPlatformHost(host)&&slug!==false)return domainMetadata();
 return {title:{absolute:'Deltha · Tu negocio, todo en un solo lugar'},description:'Organizá tus ventas, stock y facturación con ARCA. Creá la tienda de tu comercio o la carta de tu bar o restaurante.'};
}

export default async function Home(){
 const host=(await headers()).get('host'),slug=hostStore(host);
 if(slug)return TenantPage({params:Promise.resolve({slug})});
 if(slug===false)notFound();
 if(!isPlatformHost(host))return DomainPage();
 return <>
 <SiteHeader/>
 <main className="landing-main landing-v2"><MotionScope className="landing-motion"><section className="landing-hero"><div className="hero-copy" data-reveal><span className="eyebrow"><span className="tiny-star">✷</span> UN LUGAR PARA LO QUE HACÉS</span><h1>Tu negocio,<br/><em>todo en un solo lugar.</em></h1><p>Registrá ventas, controlá el stock y facturá con ARCA. Armá la tienda online de tu comercio o la carta de tu bar o restaurante.</p><div className="hero-ctas"><AccountLink className="btn primary">Probar Deltha 14 días <Icon name="arrow"/></AccountLink><a className="text-link" href="#demostraciones">Ver demostraciones <Icon name="down" size={15}/></a></div><div className="hero-note"><Icon name="check" size={16}/>Prueba de Esencial <span>·</span> Sin tarjeta ni cargos automáticos</div></div><HeroDesk/></section>
 <div className="benefit-ribbon"><span><Icon name="palette"/>Tu marca por todos lados</span><span><Icon name="bag"/>Pedidos por WhatsApp</span><span><Icon name="box"/>Productos y stock en orden</span><span><Icon name="sale"/>Tus ventas, a mano</span></div>
 <section className="template-section" id="plantillas"><div className="section-heading"><div><span className="eyebrow">PRIMERO, ENCONTRÁ TU ESTILO</span><h2>Seis estilos.<br/><em>Ninguno igual al otro.</em></h2></div><p>Un mostrador de barrio, una colección editorial, un catálogo directo. Elegí una composición, probala y hacela tuya con tu logo y tus colores.</p></div><div className="template-grid">{themes.map((t,i)=><article data-reveal className="template-card" key={t.id}><Link className="template-preview" href={'/demo/'+t.id} aria-label={'Ver plantilla '+t.name}><MiniStore theme={t.id}/><span className="preview-tag">Explorar plantilla <Icon name="arrow" size={16}/></span></Link><div className="template-caption"><div><span className="template-number">0{i+1}</span><h3>{t.name}</h3><p>{t.description}</p></div><Link className="circle-link" href={'/demo/'+t.id} aria-label={'Abrir '+t.name}><Icon name="arrow"/></Link></div><div className="template-device-links"><Link href={'/demo/'+t.id+'?dispositivo=computadora'} aria-label={'Ver '+t.name+' en computadora'}><Icon name="monitor" size={16}/>Computadora</Link><Link href={'/demo/'+t.id+'?dispositivo=celular'} aria-label={'Ver '+t.name+' en celular'}><Icon name="phone" size={16}/>Celular</Link></div></article>)}</div></section>
 <section data-reveal className="feature-section" id="incluye"><div className="feature-intro"><span className="eyebrow">LA PARTE LINDA Y LA PARTE PRÁCTICA</span><h2>Tu negocio tiene<br/>muchas cosas.<br/><em>Tenelas en un lugar.</em></h2><p>Del mostrador al celular. Un panel pensado para acompañarte en el día a día.</p><AccountLink className="btn secondary">Quiero empezar <Icon name="arrow"/></AccountLink></div><div className="features-grid">{[['palette','Una tienda con tu identidad','Tu logo, tus colores y tu estilo de letras. Tu marca también aparece en los comprobantes.'],['box','Productos bien organizados','Categorías, precios por unidad o por peso y fotos que podés cargar desde tu celular.'],['clock','Stock con memoria','Control de cantidades, lotes y fechas de vencimiento. Las cantidades se actualizan con cada venta.'],['sale','El día a día, más claro','Registrá ventas y emití facturas A, B o C con ARCA. Tu logo también acompaña tus comprobantes.']].map(([icon,title,text])=><article key={icon}><span className="feature-icon"><Icon name={icon} size={25}/></span><h3>{title}</h3><p>{text}</p></article>)}</div></section>
 <section data-reveal className="public-pricing" id="planes"><div className="section-heading"><div><span className="eyebrow">PRIMERO TU NEGOCIO. DESPUÉS, TODO LO DEMÁS.</span><h2>La gestión, incluida.<br/><em>La tienda, a tu medida.</em></h2></div><p>Facturación y stock desde el primer plan. Elegí cuánto querés sumar a tu vidriera.</p></div><PricingPlans/></section>

 <section className="how-section" id="demostraciones" aria-labelledby="demo-title">
  <div className="section-heading"><h2 id="demo-title">Conocé Deltha<br/><em>antes de empezar.</em></h2><p>Mirá ejemplos con datos ficticios desde el celular o la computadora.</p></div>
  <div className="launch-demo-grid">
   <article className="panel-card"><h3>Comercios</h3><p>Mostrá tus productos, organizá pedidos por WhatsApp y llevá el stock de tu local.</p>
    <div className="row-actions"><Link className="btn secondary" href="/demo/mercado">Ver tienda de ejemplo <Icon name="arrow" size={16}/></Link><Link className="text-link" href="/como-usar#guia-cuenta">Cómo empezar</Link></div>
   </article>
   <article className="panel-card"><h3>Bares y restaurantes</h3><p>Compartí la carta por QR y organizá las mesas y las comandas de cocina y barra.</p>
    <div className="row-actions"><Link className="btn secondary" href="/demo/menu">Ver carta de ejemplo <Icon name="arrow" size={16}/></Link><Link className="text-link" href="/como-usar#guia-mesas">Cómo preparar las mesas</Link></div>
   </article>
  </div>
  <section className="panel-card help-faq launch-faq" aria-labelledby="questions-title">
   <h3 id="questions-title">Preguntas frecuentes</h3>
   <details><summary>¿Necesito una tarjeta para probar Deltha?</summary><p>Podés probar Esencial 14 días sin tarjeta. Impulso y Expansión se habilitan cuando Mercado Pago confirma el abono.</p></details>
   <details><summary>¿Qué necesito para facturar con ARCA?</summary><p>Conectá los datos fiscales de tu negocio y un punto de venta habilitado. Podés practicar antes de emitir facturas. <Link href="/como-usar/arca">Ver la guía de ARCA.</Link></p></details>
   <details><summary>¿Dónde cancelo la renovación o descargo mis datos?</summary><p>Desde Plan y pagos podés cancelar el débito y descargar tus datos como titular. Conservás el acceso hasta que termina el período pagado.</p></details>
   <p><Link className="text-link" href="/como-usar#soporte">Ayuda y soporte <Icon name="arrow" size={16}/></Link></p>
  </section>
 </section>

 <section data-reveal className="public-agent-callout"><span className="eyebrow">RECOMENDAR TAMBIÉN SUMA</span><h2>Invitá comercios.<br/><em>Compartí el crecimiento.</em></h2><p>Recomendá Deltha a otros comercios y ganá desde un 20% por sus abonos pagados. Tu porcentaje puede crecer con los negocios que mantengan su plan vigente. Cada comercio invitado tiene una bienvenida especial.</p><Link className="btn secondary" href="/agentes">Conocer el programa de agentes ↗</Link><small>Sujeto a condiciones. No hay ingresos garantizados.</small></section>
 <section className="closing-section"><img src="/brand/deltha.webp" alt="Deltha · Tiendas online"/><div><span className="eyebrow">LAS BUENAS IDEAS MERECEN SALIR A LA CALLE</span><h2>Hagámosle lugar<br/><em>a tu marca.</em></h2><p>Probá la gestión y encontrá una plantilla que se sienta tuya. Elegís tu plan cuando estés listo para contratar.</p><AccountLink className="btn primary">Crear mi tienda <Icon name="arrow"/></AccountLink></div></section><StoreShowcase/></MotionScope></main>
 <SiteFooter/>
 </>;}
