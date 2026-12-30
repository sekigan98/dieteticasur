'use client';

import {useEffect,useRef,useState} from 'react';
import type {Settings} from '../lib/types';
import {homeDescription,homeTitle,localMapUrl,profileDescription,publicContact} from '../lib/local-presence.mjs';
import {Icon} from './Icon';

export default function LocalPresencePanel({settings,dirty,onEdit}:{settings:Settings;dirty:boolean;onEdit:()=>void}) {
  const contact=publicContact(settings);
  const [message,setMessage]=useState('');
  const [copiedLabel,setCopiedLabel]=useState('');
  const [manualCopy,setManualCopy]=useState<{label:string;text:string}|null>(null);
  const manualField=useRef<HTMLTextAreaElement>(null);
  useEffect(()=>{if(manualCopy){manualField.current?.focus();manualField.current?.select();}},[manualCopy]);
  const fields=[
    ['Nombre del negocio',contact.name],
    ['Dirección',contact.address],
    ['WhatsApp',contact.telephone],
    ['Sitio web',contact.website],
    ['Horarios',contact.hours],
  ];

  async function copy(label:string,text:string) {
    setManualCopy(null);
    setCopiedLabel('');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLabel(label);
      setMessage(`${label}: copiado.`);
    } catch {
      setManualCopy({label,text});
      setMessage('Seleccioná el texto del recuadro para copiarlo.');
    }
  }

  function copyFallback(label:string) {
    return manualCopy?.label===label?<label className="form-label presence-manual-copy">Copiá este texto<textarea ref={manualField} readOnly value={manualCopy.text} rows={label==='Descripción'?5:3} onFocus={event=>event.currentTarget.select()}/></label>:null;
  }

  return <section className="local-presence-panel" aria-label="Presencia de Dietética Sur en Google">
    <div className="presence-intro">
      <div className="presence-intro-icon"><Icon name="pin" size={25}/></div>
      <div><h2>Que te encuentren, y puedan llegar.</h2><p>Usá los mismos datos en la web, Google e Instagram. Los cambios de tu ficha se hacen desde Google.</p></div>
      <a className="button primary" href="https://business.google.com/" target="_blank" rel="noopener noreferrer">Abrir mi perfil de Google <Icon name="external" size={17}/></a>
    </div>
    {dirty&&<p className="warning-box">Hay cambios sin guardar. Acá se muestran los últimos datos guardados del catálogo.</p>}
    <div className="presence-grid">
      <section className="presence-card">
        <header><div><span className="presence-kicker">TU INFORMACIÓN PÚBLICA</span><h3>Datos del local</h3></div><button type="button" className="text-link" onClick={onEdit}>Editar datos</button></header>
        <dl className="presence-contact-list">{fields.map(([label,text])=><div key={label}><dt>{label}</dt><dd>{text||'Sin completar'}{copyFallback(label)}</dd><button type="button" className="presence-copy" aria-label={`Copiar ${label.toLowerCase()}`} disabled={!text} onClick={()=>void copy(label,text)}>{copiedLabel===label?'Copiado ✓':'Copiar'}</button></div>)}</dl>
        <a className="text-link presence-map-link" href={localMapUrl(settings)} target="_blank" rel="noopener noreferrer">Ver la dirección en Maps <Icon name="external" size={16}/></a>
      </section>
      <section className="presence-card">
        <header><div><span className="presence-kicker">PARA TU FICHA DE GOOGLE</span><h3>Contá qué ofrece Sur</h3></div></header>
        <p className="presence-description">{profileDescription(settings)}</p>
        <button type="button" className="button outline" onClick={()=>void copy('Descripción',profileDescription(settings))}>{copiedLabel==='Descripción'?'Descripción copiada ✓':'Copiar descripción'}</button>
        {copyFallback('Descripción')}
        <p className="small-note">Pegala en Editar perfil → Descripción de la empresa. Revisala antes de guardar.</p>
      </section>
    </div>
    <p className="presence-copy-status" role="status" aria-live="polite">{message}</p>
    <section className="presence-card presence-checklist">
      <header><div><span className="presence-kicker">PASO A PASO</span><h3>Revisá estos tres puntos</h3></div></header>
      <ol>
        <li><span>1</span><div><h4>Categoría, ubicación y contacto</h4><p>En Google → Editar perfil, elegí la categoría disponible que mejor describa la dietética. Comprobá el teléfono, la web, el pin del local y los horarios, también los de feriados.</p></div></li>
        <li><span>2</span><div><h4>Fotos y reseñas reales</h4><p>Subí fotos actuales del frente y los productos. En Leer reseñas → Consigue más reseñas, copiá el enlace para compartirlo con tus clientes. Pedí opiniones sinceras, sin descuentos ni premios.</p></div></li>
        <li><span>3</span><div><h4>Revisá cómo aparece tu web</h4><p>Después de publicar esta actualización, inspeccioná la página principal en Search Console y solicitá su indexación. En Sitemaps, enviá <strong>sitemap.xml</strong>. Compará consultas y clics con el paso de las semanas.</p><a className="text-link" href="https://search.google.com/search-console/" target="_blank" rel="noopener noreferrer">Abrir Search Console <Icon name="external" size={16}/></a></div></li>
      </ol>
    </section>
    <details className="presence-card presence-search-preview"><summary>Cómo presentamos la web a Google</summary><div><h3>{homeTitle}</h3><span>{contact.website}</span><p>{homeDescription}</p><small>Google puede cambiar el título y el texto que muestra. Esto no confirma la indexación ni garantiza una posición.</small></div></details>
    <p className="small-note presence-footnote">Este panel no está conectado a las estadísticas de Google. El posicionamiento depende de la relevancia, la distancia y la presencia del negocio; modificar la web es una parte del trabajo.</p>
  </section>;
}
