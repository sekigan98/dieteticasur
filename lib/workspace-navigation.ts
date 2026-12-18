import {allowedSections} from './permissions.mjs';
import type {BusinessContext,ServiceCapability} from './service-types';

export type WorkspaceSection={id:string;label:string;icon:string};
export type WorkspaceGroup={label:string;sections:WorkspaceSection[];initiallyOpen?:boolean};
export type WorkspaceDestination={section:string;query?:string;status?:string;bookingId?:string;date?:string;inquiryId?:string;quoteId?:string};

const entries=[
  ['home','Mi negocio','grid'],['sales','Ventas','sale'],['orders','Pedidos','bag'],['tables','Mesas y comandas','grid'],['drawer','Cajas y turnos','sale'],
  ['agenda','Agenda','clock'],['inquiries','Consultas y trabajos','help'],['services','Servicios','tag'],['clients','Clientes','heart'],['quotes','Presupuestos','sale'],
  ['products','Productos','bag'],['categories','Categorías','tag'],['stock','Stock y lotes','box'],['expiry','Vencimientos','clock'],['purchases','Compras y proveedores','box'],['costs','Costos y preparación','box'],
  ['design','Diseño de mi tienda','palette'],['promotions','Destacados y descuentos','tag'],['settings','Configuración','settings'],
  ['fiscal','Facturación con ARCA','sale'],['cash','Ingresos y gastos','sale'],['reports','Resumen del negocio','grid'],['billing','Plan y pagos','sale'],
  ['team','Mi equipo','heart'],['account','Mi cuenta','settings'],['help','Cómo usar','help'],
];
export const commerceSections=entries.map(([id,label,icon])=>({id,label,icon}));
export const informationalWidgets=[['weekly','Ventas de la semana'],['ranking','Productos con más ventas'],['drawer','Resumen de caja'],['setup','Primeros pasos']];
export const optionalSections=['design','promotions','reports','costs','purchases'];
export const isHospitality=(kind?:string)=>kind==='bar'||kind==='restaurant';
const catalog=['products','categories','stock','expiry','purchases','costs'];
const retailOnly=['orders','design','promotions','costs'];

export function availableSections(role?:string,kind?:string,writable=true,business?:BusinessContext|null) {
  const allowed=allowedSections(role),owner=!role||role==='owner',settings=business?.settings,history=business?.history;
  const has=(mode:ServiceCapability)=>settings?.enabled.includes(mode)===true;
  const services=business?.profile.operatingType==='services'||kind==='services';
  const agenda=has('appointments')||has('meetings')||history?.appointments||history?.meetings;
  const inquiries=has('inquiries')||history?.inquiries;
  const serviceWork=agenda||inquiries||history?.services;
  const retail=business?.retail??!services,inventory=retail||has('supplies');
  return commerceSections.filter(({id})=>{
    if(allowed&&!allowed.includes(id))return false;
    if(!writable&&!['billing','help','account'].includes(id))
      return id==='agenda'&&owner&&Boolean(history?.appointments||history?.meetings);
    if(id==='tables')return isHospitality(kind);
    if(id==='agenda')return owner&&agenda;
    if(id==='inquiries'||id==='quotes')return owner&&inquiries;
    if(id==='services')return owner&&serviceWork;
    if(id==='clients')return owner&&(services||serviceWork);
    if(id==='team'&&services)return owner&&(has('team')||history?.team);
    if(services&&retailOnly.includes(id))return retail||id==='orders'&&history?.orders;
    if(id==='stock'&&services&&settings?.operations&&history?.supplies)return owner;
    if(services&&catalog.includes(id))return inventory;
    return true;
  }).map(entry=>services&&entry.id==='stock'&&!retail?{...entry,label:'Insumos y existencias'}:
    services&&entry.id==='products'&&!retail?{...entry,label:'Fichas de insumos'}:entry);
}

export function commerceGroups(sections:WorkspaceSection[]):WorkspaceGroup[] {
  const groups=[
    {label:'Operación diaria',ids:['home','agenda','inquiries','sales','orders','tables','drawer'],initiallyOpen:true},
    {label:'Atención',ids:['services','clients','quotes']},
    {label:'Catálogo e inventario',ids:['products','categories','stock','expiry','purchases','costs']},
    {label:'Mi negocio en línea',ids:['design','promotions','settings']},
    {label:'Facturación y números',ids:['fiscal','cash','reports','billing']},
    {label:'Cuenta y equipo',ids:['team','account','help']},
  ];
  return groups.map(({label,ids,initiallyOpen})=>({label,initiallyOpen,sections:ids.flatMap(id=>sections.filter(section=>section.id===id))})).filter(group=>group.sections.length);
}

export function defaultShortcuts(kind?:string,role?:string,business?:BusinessContext|null) {
  if(role==='waiter')return ['tables','help','account'];
  if(role==='cashier')return isHospitality(kind)?['tables','sales','orders','cash']:['sales','orders','cash','fiscal'];
  const available=availableSections(role,kind,true,business);
  if(kind==='services'||available.some(section=>section.id==='agenda'||section.id==='inquiries'))
    return ['agenda','inquiries','services','clients','sales','fiscal'].filter(id=>available.some(section=>section.id===id)).slice(0,4);
  return isHospitality(kind)?['tables','products','drawer','fiscal']:['orders','products','drawer','fiscal'];
}
