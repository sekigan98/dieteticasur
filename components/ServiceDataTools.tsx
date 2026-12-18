'use client';

import {useState} from 'react';
import {api} from '../lib/client';

const root='/api/services/operations/';
const exportsList=[
 ['clients','Clientes'],['services','Servicios'],['products','Productos'],['bookings','Turnos y reuniones'],
 ['inquiries','Consultas y trabajos'],['quotes','Presupuestos'],['operations','Cierres y cobros'],
];
type Row={row:number;name:string;status:'ready'|'review'|'error'|'duplicate';message:string};
type ImportView={report:Row[];ready:number;token:string};
type Upload={format:'csv'|'xlsx';content:string;name:string};

function readExcel(file:File){
 return new Promise<string>((resolve,reject)=>{
  const reader=new FileReader();reader.onerror=()=>reject(Error('No pudimos leer el archivo.'));
  reader.onload=()=>resolve(String(reader.result).split(',')[1]||'');reader.readAsDataURL(file);
 });
}
export default function ServiceDataTools({writable,client}:{writable:boolean;client?:string}){
  const [kind,setKind]=useState('clients'),[file,setFile]=useState<Upload|null>(null),[preview,setPreview]=useState<ImportView|null>(null);
  const [result,setResult]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[privacy,setPrivacy]=useState(false),[names,setNames]=useState(false);
  const [attempt,setAttempt]=useState('');
  async function openFile(selected?:File){
    setFile(null);setPreview(null);setResult('');setError('');setPrivacy(false);setNames(false);
    if(!selected)return;
    if(selected.size>2e6){setError('Elegí una planilla de hasta 2 MB.');return;}
    setBusy(true);
    try{
      const format=selected.name.toLowerCase().endsWith('.xlsx')?'xlsx':'csv';
      setFile({format,name:selected.name,content:format==='csv'?await selected.text():await readExcel(selected)});
    }catch(error){setError((error as Error).message);}
    finally{setBusy(false);}
  }
  async function submit(confirm:boolean){
    if(!file)return;
    setBusy(true);setError('');setResult('');
    try{
      const data=await api('services/operations/import',{method:'POST',body:JSON.stringify({
        kind,format:file.format,content:file.content,...(confirm?{confirm:true,requestId:attempt,token:preview?.token,
          confirmPrivacy:privacy,confirmNames:names}:{})
      })});
      if(confirm){setResult('Guardaste '+data.imported+' fichas. Quedaron '+data.skipped+' filas para revisar.');setPreview(null);setFile(null);}
      else{setPreview(data);setAttempt(crypto.randomUUID());}
    }catch(error){setError((error as Error).message);}
    finally{setBusy(false);}
  }
  return <details className="service-ops-details service-data-tools">
    <summary>{client?'Exportar historial del cliente':'Importar o exportar datos'}</summary>
    <div className="row-actions">{exportsList.filter(([key])=>!client||!['products','services'].includes(key)).map(([key,label])=>
      <a className="btn secondary" key={key} href={root+'export?'+new URLSearchParams({kind:key,...(client?{client}:{})})}>{label} CSV</a>)}</div>
    {writable&&!client&&<div className="service-ops-form">
      <h3>Importar fichas</h3>
      <div className="service-ops-grid"><label>Tipo de ficha<select value={kind} disabled={busy} onChange={e=>{
        setKind(e.target.value);setPreview(null);setFile(null);setResult('');setError('');
      }}><option value="clients">Clientes</option><option value="services">Servicios</option></select></label>
      <a className="btn secondary" href={root+'template?kind='+kind}>Descargar plantilla</a></div>
      <label>Planilla CSV o Excel<input key={kind+(file?.name??'')} type="file" accept=".csv,.xlsx" disabled={busy} onChange={e=>void openFile(e.target.files?.[0])}/></label>
      {file&&<p className="form-note">{file.name}</p>}
      {error&&<p className="alert error" role="alert">{error}</p>}
      {result&&<p className="alert success" role="status">{result}</p>}
      <button type="button" className="btn secondary" disabled={!file||busy} onClick={()=>void submit(false)}>Revisar planilla</button>
      {preview&&<>
        <p role="status">{preview.ready} fichas listas para guardar.</p>
        <div className="service-import-rows" tabIndex={0} aria-label="Resultados por fila">{preview.report.map(row=><p key={row.row}>
          <strong>Fila {row.row} · {row.name||'Sin nombre'}</strong><br/>{row.message||'Lista para guardar'}</p>)}</div>
        <label className="check"><input type="checkbox" checked={privacy} onChange={e=>setPrivacy(e.target.checked)}/> Tengo autorización para usar estos datos.</label>
        {preview.report.some(row=>row.status==='review')&&<label className="check"><input type="checkbox" checked={names} onChange={e=>setNames(e.target.checked)}/>
          Revisé los nombres que coinciden y quiero guardar las fichas como contactos independientes.</label>}
        <button type="button" className="btn primary" disabled={!privacy||!preview.ready||busy||preview.report.some(row=>row.status==='review')&&!names}
          onClick={()=>void submit(true)}>Guardar fichas válidas</button>
      </>}
    </div>}
  </details>;
}
