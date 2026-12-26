import {randomUUID} from 'node:crypto';
import {bodyJSON,requireAdmin,HttpError,json} from './security.mjs';

const key='sur-directory-v1';
const clean=(value,max)=>String(value??'').trim().slice(0,max);
export const contactPhone=value=>clean(value,30).replace(/\D/g,'');

export function validateContact(input){
 const name=clean(input.name,120),phone=clean(input.phone,30),email=clean(input.email,160),address=clean(input.address,240),notes=clean(input.notes,500);
 if(!name)throw new HttpError(400,'Ingresá el nombre del contacto.');
 if(phone&&contactPhone(phone).length<6)throw new HttpError(400,'Revisá el teléfono del contacto.');
 if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new HttpError(400,'Revisá el correo del contacto.');
 return{name,phone,email,address,notes};
}

export async function saveContact(store,kind,input,{automatic=false}={}){
 if(!['customers','suppliers'].includes(kind))throw new HttpError(400,'Directorio inválido.');
 const fields=validateContact(input);
 for(let attempt=0;attempt<8;attempt++){
  const old=await store.getWithMetadata(key,{type:'json'}),data=structuredClone(old?.data||{customers:[],suppliers:[]});
  const rows=data[kind]||[],phone=contactPhone(fields.phone);
  const existing=rows.find(row=>input.id?row.id===input.id:phone?contactPhone(row.phone)===phone:!automatic&&row.name.toLocaleLowerCase('es')===fields.name.toLocaleLowerCase('es'));
  if(input.id&&!existing)throw new HttpError(404,'El contacto ya no está disponible.');
  if(input.updatedAt&&existing?.updatedAt!==input.updatedAt)throw new HttpError(409,'Este contacto se editó desde otro dispositivo. Actualizá sus datos.');
  if(!existing&&rows.length>=10000)throw new HttpError(400,'El directorio alcanzó su límite de contactos.');
  const values=automatic&&existing?{...existing,...Object.fromEntries(Object.entries(fields).filter(([,value])=>value))}:fields;
  const row={...values,id:existing?.id||randomUUID(),createdAt:existing?.createdAt||new Date().toISOString(),updatedAt:new Date().toISOString()};
  data[kind]=existing?rows.map(value=>value.id===row.id?row:value):[...rows,row];
  const saved=await store.setJSON(key,data,old?{onlyIfMatch:old.etag}:{onlyIfNew:true});
  if(saved.modified)return row;
 }
 throw new HttpError(409,'Los contactos cambiaron al mismo tiempo. Volvé a guardar.');
}

export async function readDirectory(store){
 return await store.get(key,{type:'json'})||{customers:[],suppliers:[]};
}

export async function directoryApi(req,services){
 requireAdmin(req);
 if(req.method==='GET'){
  const data=await readDirectory(services.finance),q=(new URL(req.url).searchParams.get('q')||'').toLowerCase();
  return json(Object.fromEntries(['customers','suppliers'].map(kind=>[kind,data[kind].filter(row=>!q||(row.name+' '+row.phone+' '+row.email).toLowerCase().includes(q)).sort((a,b)=>a.name.localeCompare(b.name,'es'))])));
 }
 if(req.method!=='POST')throw new HttpError(405,'Método no permitido.');
 const body=await bodyJSON(req,5000);
 return json({contact:await saveContact(services.finance,body.kind,body.contact)});
}
