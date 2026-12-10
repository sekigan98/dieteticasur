'use client';
import {useEffect,useRef,useState,type ReactNode} from 'react';

export default function SettingsGroup({title,description,initialOpen=false,lazy=false,mobileCollapsed=false,children}:{title:string;description:string;initialOpen?:boolean;lazy?:boolean;mobileCollapsed?:boolean;children:ReactNode}){
  // El elemento nativo conserva su apertura; el estado solo controla el contenido diferido.
  const [expanded,setExpanded]=useState(initialOpen),details=useRef<HTMLDetailsElement>(null);
  useEffect(()=>{
    if(!mobileCollapsed)return;
    const mobile=matchMedia('(max-width:760px)'),update=()=>{if(details.current)details.current.open=!mobile.matches;setExpanded(!mobile.matches);};
    update();mobile.addEventListener('change',update);return()=>mobile.removeEventListener('change',update);
  },[mobileCollapsed]);
  return <details ref={details} className="admin-settings-group" open={initialOpen} onToggle={event=>setExpanded(event.currentTarget.open)}>
    <summary><span><strong>{title}</strong><small>{description}</small></span></summary>
    <div className="admin-settings-content">{!lazy||expanded?children:null}</div>
  </details>;
}
