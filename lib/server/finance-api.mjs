import { emptyFinance,applyFinanceCommand } from '../finance.mjs';
import { requireAdmin,bodyJSON,HttpError,json } from './security.mjs';
export async function financeApi(req,store){
  requireAdmin(req);const year=Number(new URL(req.url).searchParams.get('year'));
  if(!Number.isInteger(year)||year<2020||year>2100)throw new HttpError(400,'Elegí un año entre 2020 y 2100.');
  const key=`year-${year}`;
  if(req.method==='GET')return json(await store.get(key,{type:'json'})||emptyFinance(year));
  if(req.method!=='POST')throw new HttpError(405,'Método no permitido.');
  const command=await bodyJSON(req,2500000);const previous=await store.getWithMetadata(key,{type:'json'});const current=previous?.data||emptyFinance(year);
  if(current.version!==command.version)throw new HttpError(409,'Otra persona guardó movimientos. Actualizá los datos antes de continuar; tu formulario sigue abierto.');
  let next;try{next=applyFinanceCommand(current,command);}catch(e){throw new HttpError(400,e.message);}
  const result=await store.setJSON(key,next,previous?{onlyIfMatch:previous.etag}:{onlyIfNew:true});
  if(!result.modified)throw new HttpError(409,'Se guardaron cambios al mismo tiempo. Actualizá los datos y repetí la operación.');
  return json(next);
}
