'use client';
import {useState} from 'react';

export default function UberCatalogExport(){
  const [busy,setBusy]=useState(false),[noAlcohol,setNoAlcohol]=useState(false),[error,setError]=useState('');

  async function download(){
    setBusy(true);
    setError('');
    try{
      const response=await fetch(`/api/admin/catalogo-uber-eats${noAlcohol?'?sinAlcohol=1':''}`,{cache:'no-store'});
      if(!response.ok){
        const data=await response.json().catch(()=>null);
        throw Error(data?.error||'No se pudo descargar el catálogo. Volvé a intentar.');
      }
      const url=URL.createObjectURL(await response.blob());
      const link=document.createElement('a');
      link.href=url;
      link.download='Dietetica_Sur_Catalogo_Uber_Eats.xlsx';
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),60000);
    }catch(error){setError((error as Error).message);}
    finally{setBusy(false);}
  }

  return <section className="uber-export">
    <div><h3>Catálogo para Uber Eats</h3><p>Descargá los productos activos del catálogo guardado en la plantilla de Uber Eats. Los precios por peso se expresan por kilo.</p></div>
    <label className="check-label"><input type="checkbox" checked={noAlcohol} disabled={busy} onChange={e=>setNoAlcohol(e.target.checked)}/>Todos los productos del catálogo son sin alcohol</label>
    <button type="button" className="button outline" disabled={busy} onClick={()=>void download()}>{busy?'Preparando Excel…':'Descargar Excel para Uber Eats'}</button>
    {error&&<p className="error-box" role="alert">{error}</p>}
  </section>;
}
