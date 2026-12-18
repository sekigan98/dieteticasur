'use client';

import {useEffect,useRef,useState} from 'react';
import {api} from '../lib/client';
import {money} from '../lib/shop.mjs';
import {amountCents,amountText} from '../lib/payments.mjs';
import {CommissionFields} from './ServiceInventory';

type Rules={ownAgenda:boolean;commission:{kind:'percent'|'fixed';value:number}|null};
type Person={id:string;name:string;active:boolean;linked:boolean;revision:number;rules:Rules};
type Commission={closure_id:string;amount_cents:string;name:string;service:string;state:'accrued'|'void'|'paid';created_at:string};
type Team={people:Person[];commissions:Commission[];sums:{accrued:string;paid:string}};
const path='services/operations/';

export default function ServiceTeamOperations({writable,enabled,methods}:{writable:boolean;enabled:boolean;methods:string[]}){
  const [data,setData]=useState<Team|null>(null),[who,setWho]=useState<Person|null>(null),[kind,setKind]=useState(''),[value,setValue]=useState('');
  const [chosen,setChosen]=useState<Commission|null>(null),[method,setMethod]=useState(''),[reference,setReference]=useState('');
  const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
  const request=useRef({key:'',id:''});
  async function load(){setData(await api(path+'team'));}
  useEffect(()=>{void load().catch(error=>setError(error.message));},[]);
  function edit(person:Person){
    setWho(person);setKind(person.rules.commission?.kind||'');setValue(person.rules.commission?amountText(person.rules.commission.value):'');
  }
  async function save(){
    if(!who)return;
    setBusy(true);setError('');setNotice('');
    try{
      const amount=amountCents(value);
      if(kind&&amount===null)throw Error('Revisá el porcentaje o importe.');
      setData(await api(path+'team',{method:'PUT',body:JSON.stringify({id:who.id,revision:who.revision,
        ownAgenda:who.rules.ownAgenda,commission:kind?{kind,value:amount}:null})}));
      setWho(null);setNotice('Preferencias guardadas.');
    }catch(error){setError((error as Error).message);}
    finally{setBusy(false);}
  }
  async function commission(){
    if(!chosen)return;
    const command={id:chosen.closure_id,action:chosen.state==='paid'?'reverse':'pay',method,reference,confirm:true};
    const key=JSON.stringify(command);
    if(request.current.key!==key)request.current={key,id:crypto.randomUUID()};
    setBusy(true);setError('');setNotice('');
    try{
      await api(path+'commission',{method:'POST',body:JSON.stringify({...command,requestId:request.current.id})});
      setNotice(chosen.state==='paid'?'Corrección registrada.':'Pago de comisión registrado.');
      setChosen(null);request.current={key:'',id:''};await load();
    }catch(error){setError((error as Error).message);}
    finally{setBusy(false);}
  }
  if(data&&!enabled&&!data.commissions.length)return null;
  return <section className="panel-card service-panel">
    <h2>Agenda y comisiones del equipo</h2>
    {error&&<p className="alert error" role="alert">{error}</p>}{notice&&<p className="alert success" role="status">{notice}</p>}
    {data&&<>
      <div className="service-totals"><span>Devengadas <strong>{money(Number(data.sums.accrued))}</strong></span>
        <span>Pagadas <strong>{money(Number(data.sums.paid))}</strong></span></div>
      {enabled&&<div className="service-dense-list">{data.people.filter(person=>person.active).map(person=><button
        key={person.id} type="button" disabled={!writable} onClick={()=>edit(person)}>
        <strong>{person.name}</strong><span>{person.rules.ownAgenda?'Agenda individual habilitada':'Configurar agenda y comisión'}</span>
      </button>)}</div>}
      {who&&<form className="service-ops-form" onSubmit={e=>{e.preventDefault();void save();}}><fieldset disabled={busy}>
        <h3>{who.name}</h3>
        <label className="check"><input type="checkbox" disabled={!who.linked} checked={who.rules.ownAgenda} onChange={e=>setWho({...who,rules:{...who.rules,ownAgenda:e.target.checked}})}/>
          Puede consultar sus propias citas</label>
        {!who.linked&&<p className="form-note">Vinculá primero una cuenta de Equipo desde Agenda → Disponibilidad.</p>}
        <CommissionFields kind={kind} value={value} onChange={(kind,value)=>{setKind(kind);setValue(value);}}/>
        <p className="form-note">La regla individual tiene prioridad sobre la de la ficha de servicio. Los cierres hechos conservan su cálculo.</p>
        <div className="row-actions"><button type="button" className="btn secondary" onClick={()=>setWho(null)}>Cancelar</button>
          <button className="btn primary">Guardar preferencias</button></div>
      </fieldset></form>}
      {chosen&&<form className="service-ops-form" onSubmit={e=>{e.preventDefault();void commission();}}><fieldset disabled={busy}>
        <h3>{chosen.state==='paid'?'Corregir pago':'Registrar un pago realizado'}</h3>
        <p>{chosen.name} · {money(Number(chosen.amount_cents))}</p>
        {chosen.state==='accrued'&&<label>Medio de pago<select value={method} required onChange={e=>setMethod(e.target.value)}>
          <option value="">Elegí cómo pagaste</option>{methods.map(method=><option key={method}>{method}</option>)}</select></label>}
        <label>{chosen.state==='paid'?'Motivo de la corrección':'Referencia del pago'}<input required={chosen.state==='paid'} maxLength={160}
          value={reference} onChange={e=>setReference(e.target.value)}/></label>
        <div className="row-actions"><button type="button" className="btn secondary" onClick={()=>setChosen(null)}>Cancelar</button>
          <button className="btn primary">Confirmar registro</button></div>
      </fieldset></form>}
      <ul className="service-summary-list">{data.commissions.map(row=><li key={row.closure_id}>
        <span><strong>{row.name}</strong><small>{row.service} · {row.state==='accrued'?'Devengada':row.state==='paid'?'Pagada':'Anulada'}</small></span>
        <span>{money(Number(row.amount_cents))}{writable&&row.state!=='void'&&<button type="button" className="text-btn"
          onClick={()=>{setChosen(row);setMethod('');setReference('');}}>{row.state==='accrued'?'Registrar pago':'Corregir pago'}</button>}</span>
      </li>)}</ul>
      {!data.commissions.length&&<p className="empty">Todavía no hay comisiones registradas.</p>}
    </>}
  </section>;
}
