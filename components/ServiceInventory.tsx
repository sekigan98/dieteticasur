'use client';

import {useEffect,useRef,useState} from 'react';
import {api} from '../lib/client';
import {amountCents,amountText} from '../lib/payments.mjs';
import {supplyUnits} from '../lib/service-measures.mjs';
import {money} from '../lib/shop.mjs';
import WorkspaceOverlay from './WorkspaceOverlay';

const path='services/operations/';
type Unit='g'|'ml'|'unit';
type Supply={id:string;name:string;kind:'tool'|'consumable';unit:Unit;quantity:number;lowAt:number;revision:number;active:boolean;maintenanceOn:string|null;
  costCents:number|null;costQuantity:number|null};
type Movement={id:string;kind:string;delta:number;data:{description?:string;amountCents?:number;balance:number;unit:Unit};created_at:string};
type Active={supply:Supply;movements:Movement[]};
type Commission={kind:'percent'|'fixed';value:number}|null;
const labelForUnit=(unit:Unit)=>supplyUnits[unit];
const emptySupply={id:'',kind:'consumable',unit:'unit',name:'',lowAt:'0',active:true,revision:0};
const emptyMovement={kind:'purchase',quantity:'',unit:'unit',remove:false,description:'',price:'',paid:false,method:'',nextOn:''};
const movementNames:Record<string,string>={purchase:'Compra',adjustment:'Ajuste',maintenance:'Mantenimiento',consumption:'Consumo en atención'};

export default function ServiceInventory({writable,methods,enabled}:{writable:boolean;methods:string[];enabled:boolean}){
  const [rows,setRows]=useState<Supply[]>([]),[current,setCurrent]=useState<Active|null>(null);
  const [query,setQuery]=useState(''),[archive,setArchive]=useState(false),[after,setAfter]=useState<string|null>(null),[busy,setBusy]=useState(false);
  const [form,setForm]=useState<typeof emptySupply|null>(null),[moving,setMoving]=useState<typeof emptyMovement|null>(null);
  const [error,setError]=useState(''),[notice,setNotice]=useState(''),request=useRef({key:'',id:''});
  const canEdit=writable&&enabled;
  async function list(append=false){
    setBusy(true);setError('');
    try{
      const response=await api(path+'supplies?'+new URLSearchParams({q:query,archived:archive?'1':'0',after:append&&after?after:''}));
      setRows(old=>append?[...old,...response.supplies]:response.supplies);setAfter(response.next);
    }catch(error){setError((error as Error).message);}
    finally{setBusy(false);}
  }
  async function open(id:string){
    setBusy(true);setError('');
    try{setCurrent(await api(path+'supplies?id='+id));}
    catch(error){setError((error as Error).message);}
    finally{setBusy(false);}
  }
  useEffect(()=>{void list();},[archive]);
  async function save(){
    if(!form)return;
    setBusy(true);setError('');
    try{
      const response=await api(path+'supply',{method:'PUT',body:JSON.stringify(form)});
      setForm(null);await open(response.supply.id);await list();setNotice('Ficha guardada.');
    }catch(error){setError((error as Error).message);}
    finally{setBusy(false);}
  }
  async function record(){
    if(!current||!moving)return;
    const cost=moving.price?amountCents(moving.price):0;
    if(cost===null){setError('Revisá el importe.');return;}
    const body={...moving,id:current.supply.id,costCents:cost,nextOn:moving.nextOn||null};
    const key=JSON.stringify(body);
    if(request.current.key!==key)request.current={key,id:crypto.randomUUID()};
    setBusy(true);setError('');
    try{
      await api(path+'supply-movement',{method:'POST',body:JSON.stringify({...body,requestId:request.current.id})});
      setMoving(null);request.current={key:'',id:''};await open(current.supply.id);await list();setNotice('Movimiento registrado.');
    }catch(error){setError((error as Error).message);}
    finally{setBusy(false);}
  }
  return <section className="panel-card service-panel">
    <div className="card-heading"><div><h2>Insumos y herramientas</h2><p>Compras, ajustes, consumos y mantenimiento.</p></div>
      {canEdit&&!form&&<button type="button" className="btn primary" onClick={()=>{setForm({...emptySupply,id:crypto.randomUUID()});setNotice('');}}>Nuevo insumo</button>}</div>
    {!enabled&&<p className="form-note">Insumos está pausado. El historial sigue disponible.</p>}
    {error&&<p className="alert error" role="alert">{error}</p>}{notice&&<p role="status" className="alert success">{notice}</p>}
    {form&&<form className="service-ops-form" onSubmit={e=>{e.preventDefault();void save();}}><fieldset disabled={busy}>
      <div className="service-ops-grid">
        <label>Nombre<input required maxLength={100} value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label>
        <label>Tipo<select disabled={!!form.revision} value={form.kind} onChange={e=>setForm({...form,kind:e.target.value,unit:e.target.value==='tool'?'unit':form.unit})}>
          <option value="consumable">Consumible</option><option value="tool">Herramienta reutilizable</option></select></label>
        <label>Unidad<select disabled={!!form.revision||form.kind==='tool'} value={form.unit} onChange={e=>setForm({...form,unit:e.target.value})}>
          <option value="unit">Unidades</option><option value="g">Gramos</option><option value="ml">Mililitros</option></select></label>
        <label>Avisar si queda hasta<input inputMode="numeric" value={form.lowAt} required onChange={e=>setForm({...form,lowAt:e.target.value})}/></label>
      </div>
      {form.revision>0&&<label className="check"><input type="checkbox" checked={form.active} onChange={e=>setForm({...form,active:e.target.checked})}/> Ficha activa</label>}
      <div className="row-actions"><button type="button" className="btn secondary" onClick={()=>setForm(null)}>Cancelar</button><button className="btn primary">Guardar insumo</button></div>
    </fieldset></form>}
    {current&&!form&&<>
      <div className="service-ops-box"><div className="card-heading"><div><h3>{current.supply.name}</h3>
        <p>{current.supply.quantity} {labelForUnit(current.supply.unit)} disponibles{current.supply.maintenanceOn?' · Revisar el '+String(current.supply.maintenanceOn).slice(0,10):''}</p></div>
        <button className="btn secondary" type="button" onClick={()=>{setCurrent(null);setMoving(null);}}>Volver a insumos</button></div>
        {current.supply.costCents!==null&&<p className="form-note">Última compra · {money(current.supply.costCents)} por {current.supply.costQuantity} {labelForUnit(current.supply.unit)}</p>}
        {canEdit&&<div className="row-actions"><button className="text-btn" type="button" onClick={()=>setForm({...current.supply,lowAt:String(current.supply.lowAt)})}>Editar ficha</button>
          {current.supply.active&&<button type="button" className="btn primary" onClick={()=>setMoving({...emptyMovement,unit:current.supply.unit})}>Registrar movimiento</button>}</div>}</div>
      {moving&&<form className="service-ops-form" onSubmit={e=>{e.preventDefault();void record();}}><fieldset disabled={busy}>
        <div className="service-ops-grid"><label>Movimiento<select value={moving.kind} onChange={e=>setMoving({...moving,kind:e.target.value,price:'',paid:false})}>
          <option value="purchase">Compra</option><option value="adjustment">Ajuste de existencias</option>{current.supply.kind==='tool'&&<option value="maintenance">Mantenimiento</option>}</select></label>
          <label>{moving.kind==='purchase'?'Proveedor':'Motivo'}<input required value={moving.description} maxLength={180} onChange={e=>setMoving({...moving,description:e.target.value})}/></label>
          {moving.kind!=='maintenance'&&<><label>Cantidad<input required inputMode="decimal" value={moving.quantity} onChange={e=>setMoving({...moving,quantity:e.target.value})}/></label>
            <label>Unidad<select value={moving.unit} onChange={e=>setMoving({...moving,unit:e.target.value})}>
              <option value={current.supply.unit}>{labelForUnit(current.supply.unit)}</option>{current.supply.unit==='g'&&<option value="kg">kg</option>}
              {current.supply.unit==='ml'&&<option value="l">litros</option>}</select></label></>}
          {moving.kind==='adjustment'?<label className="check"><input type="checkbox" checked={moving.remove} onChange={e=>setMoving({...moving,remove:e.target.checked})}/> Restar del stock</label>:
            <label>Costo total<input required={moving.kind==='purchase'} inputMode="decimal" value={moving.price} onChange={e=>setMoving({...moving,price:e.target.value})}/></label>}
          {moving.kind==='maintenance'&&<label>Próximo mantenimiento<input type="date" value={moving.nextOn} onChange={e=>setMoving({...moving,nextOn:e.target.value})}/></label>}
          {moving.paid&&<label>Medio de pago<select required value={moving.method} onChange={e=>setMoving({...moving,method:e.target.value})}>
            <option value="">Elegí cómo pagaste</option>{methods.map(method=><option key={method}>{method}</option>)}</select></label>}
        </div>
        {moving.kind!=='adjustment'&&<label className="check"><input type="checkbox" checked={moving.paid} onChange={e=>setMoving({...moving,paid:e.target.checked})}/> Pagado · registrar el gasto</label>}
        <div className="row-actions"><button type="button" className="btn secondary" onClick={()=>setMoving(null)}>Cancelar</button>
          <button className="btn primary">Guardar movimiento</button></div>
      </fieldset></form>}
      <ul className="service-summary-list">{current.movements.map(item=><li key={item.id}><span>{movementNames[item.kind]}{item.data.description?' · '+item.data.description:''}
        <small>{new Date(item.created_at).toLocaleDateString('es-AR')}</small></span><strong>{item.delta>0?'+':''}{item.delta} {labelForUnit(item.data.unit)}</strong></li>)}</ul>
    </>}
    {!form&&!current&&<>
      <form className="service-inline-form" onSubmit={e=>{e.preventDefault();void list();}}><label>Buscar insumo<input value={query} type="search" onChange={e=>setQuery(e.target.value)}/></label>
        <button className="btn secondary" disabled={busy}>Buscar</button></form>
      <label className="check"><input type="checkbox" checked={archive} onChange={e=>setArchive(e.target.checked)}/> Incluir fichas archivadas</label>
      <div className="service-dense-list">{rows.map(row=><button key={row.id} type="button" onClick={()=>void open(row.id)}>
        <span><strong>{row.name}</strong><small>{row.active?row.kind==='tool'?'Herramienta':'Consumible':'Archivado'}</small></span>
        <span>{row.quantity} {labelForUnit(row.unit)}<small>{row.active&&row.quantity<=row.lowAt?'Stock bajo':''}</small></span>
      </button>)}</div>
      {!busy&&!rows.length&&<p className="empty">Todavía no hay insumos para mostrar.</p>}
      {after&&<button type="button" className="btn secondary" disabled={busy} onClick={()=>void list(true)}>Ver más insumos</button>}
    </>}
  </section>;
}

export function CommissionFields({kind,value,onChange}:{kind:string;value:string;onChange:(kind:string,value:string)=>void}){
  return <div className="service-ops-grid"><label>Comisión de equipo<select value={kind} onChange={e=>onChange(e.target.value,'')}>
    <option value="">Sin regla propia</option><option value="percent">Porcentaje sobre el importe de servicios</option><option value="fixed">Importe por cierre</option>
  </select></label>{kind&&<label>{kind==='percent'?'Porcentaje':'Importe en pesos'}<input inputMode="decimal" value={value} required onChange={e=>onChange(kind,e.target.value)}/></label>}</div>;
}

export function ServiceRecipe({service,writable,inventory,team,onClose}:{service:{id:string;name:string};writable:boolean;inventory:boolean;team:boolean;onClose:()=>void}){
  const [revision,setRevision]=useState<number|null>(null),[items,setItems]=useState<{id:string;quantity:string;unit:Unit}[]>([]);
  const [supplies,setSupplies]=useState<Supply[]>([]),[page,setPage]=useState<string|null>(null),[cost,setCost]=useState('');
  const [commission,setCommission]=useState({kind:'',value:''}),[selected,setSelected]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  async function fetchSupplies(after=''){
    if(!inventory)return;
    const result=await api(path+'supplies?'+new URLSearchParams({after}));
    setSupplies(old=>after?[...old,...result.supplies]:result.supplies);setPage(result.next);
  }
  useEffect(()=>{
    void Promise.all([api(path+'recipe?id='+service.id),fetchSupplies()]).then(([recipe])=>{
      setRevision(recipe.revision);setItems(recipe.items.map((item:{id:string;quantity:number;unit:Unit})=>({...item,quantity:String(item.quantity)})));
      setCost(recipe.extraCostCents===null?'':amountText(recipe.extraCostCents));const rule=recipe.commission as Commission;
      if(rule)setCommission({kind:rule.kind,value:amountText(rule.value)});
    }).catch(error=>setError(error.message));
  },[service.id]);
  async function save(){
    setBusy(true);setError('');
    try{
      const amount=cost?amountCents(cost):null,value=amountCents(commission.value);
      if(cost&&amount===null||commission.kind&&value===null)throw Error('Revisá el costo y la comisión indicados.');
      await api(path+'recipe',{method:'PUT',body:JSON.stringify({serviceId:service.id,revision,items,
        extraCostCents:amount,commission:commission.kind?{kind:commission.kind,value}:null})});
      onClose();
    }catch(error){setError((error as Error).message);}
    finally{setBusy(false);}
  }
  return <WorkspaceOverlay title="Costos y receta" className="service-closure-dialog" onClose={onClose} locked={busy}>
    <p>{service.name}</p>
    {error&&<p className="alert error" role="alert">{error}</p>}
    {revision!==null?<form className="service-ops-form" onSubmit={e=>{e.preventDefault();void save();}}><fieldset disabled={busy||!writable}>
      <label>Otros costos directos por servicio<input inputMode="decimal" value={cost} onChange={e=>setCost(e.target.value)}/>
        <small>Dejalo vacío si están pendientes de cálculo. Usá 0 si ya verificaste que no hay otros costos.</small></label>
      {team&&<CommissionFields {...commission} onChange={(kind,value)=>setCommission({kind,value})}/>}
      {inventory&&<div className="service-ops-grid">
        <label>Consumible<select value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Elegí un insumo</option>
          {supplies.filter(item=>item.kind==='consumable'&&!items.some(line=>line.id===item.id)).map(item=><option key={item.id} value={item.id}>{item.name} · {item.unit}</option>)}</select></label>
        <button type="button" className="btn secondary" disabled={!selected} onClick={()=>{
          const item=supplies.find(item=>item.id===selected);if(item){setItems([...items,{id:item.id,unit:item.unit,quantity:''}]);setSelected('');}
        }}>Agregar a la receta</button>
        {page&&<button type="button" className="text-btn" onClick={()=>void fetchSupplies(page).catch(error=>setError(error.message))}>Cargar más insumos</button>}
      </div>}
      {items.map(item=><div key={item.id} className="service-ops-grid">
        <label>{supplies.find(s=>s.id===item.id)?.name||'Insumo de la receta'} · {item.unit}<input inputMode="decimal" required value={item.quantity}
          onChange={e=>setItems(items.map(line=>line.id===item.id?{...line,quantity:e.target.value}:line))}/></label>
        <button type="button" className="text-btn" onClick={()=>setItems(items.filter(line=>line.id!==item.id))}>Quitar de la receta</button>
      </div>)}
      <button className="btn primary">Guardar receta</button>
    </fieldset></form>:!error&&<p role="status">Cargando receta…</p>}
  </WorkspaceOverlay>;
}
