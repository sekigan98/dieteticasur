'use client';

import {useState} from 'react';
import {industries,operatingTypes} from '../lib/business-model.mjs';
import type {OperatingType} from '../lib/service-types';

export default function BusinessSelectionFields({includeServices=false,confirmation=false}:{
  includeServices?:boolean;confirmation?:boolean;
}) {
  const [mode,setMode]=useState<OperatingType|''>(''),[industry,setIndustry]=useState(''),[confirmed,setConfirmed]=useState(false);
  const selected=operatingTypes.find(entry=>entry.id===mode);
  return <fieldset className="business-selection">
    <legend>Cómo funciona tu negocio</legend>
    <label>Tipo de negocio<select required name="operatingType" value={mode} onChange={event=>{
      setMode(event.target.value as OperatingType|'');setIndustry('');setConfirmed(false);
    }}>
      <option value="">Elegí una modalidad</option>
      {operatingTypes.filter(type=>includeServices||type.id!=='services').map(type=><option key={type.id} value={type.id}>{type.label}{confirmation&&type.id==='services'?' (prueba)':''}</option>)}
    </select></label>
    {selected?<p className="form-note">{selected.description}</p>:<p className="form-note">Comercio organiza productos. Gastronomía suma carta y mesas.{includeServices?' Servicios está en prueba con turnos, reuniones y consultas.':''}</p>}
    {mode&&<label>Rubro<select required name="industry" value={industry} onChange={event=>{setIndustry(event.target.value);setConfirmed(false);}}>
      <option value="">Elegí tu rubro</option>{industries[mode].map(([id,label])=><option key={id} value={id}>{label}</option>)}
    </select></label>}
    {confirmation&&mode&&industry&&<label className="check business-confirm">
      <input required name="confirmBusiness" type="checkbox" checked={confirmed} onChange={event=>setConfirmed(event.target.checked)}/>
      <span>Confirmo el tipo y el rubro. Si mi negocio cambia, voy a poder pedir una revisión a Deltha.</span>
    </label>}
  </fieldset>;
}
