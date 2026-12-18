import Link from 'next/link';
import SiteHeader from '../../components/SiteHeader';
import HelpCenter from '../../components/HelpCenter';
import SiteFooter from '../../components/SiteFooter';
import {DEFAULT_CONTACT_EMAIL} from '../../lib/legal.mjs';
export const metadata={title:'Cómo usar Deltha',description:'Guías para configurar tu tienda, cargar productos, controlar stock y registrar ventas en Deltha.'};
export default function Page(){
 return <><SiteHeader/><main className="help-page">
  <section className="panel-card launch-support" id="soporte" aria-labelledby="support-title">
   <h1 id="support-title">Cómo usar Deltha</h1>
   <p>Encontrá el paso que necesitás. Si algo falla, escribinos con la dirección de tu tienda, qué estabas haciendo y la referencia que te mostró el panel.</p>
   <a className="text-link" href={'mailto:'+DEFAULT_CONTACT_EMAIL}>Contactar a Deltha · {DEFAULT_CONTACT_EMAIL}</a>
  </section>
  <HelpCenter/>
 </main><SiteFooter/></>;
}
