import {identity,session,jsonBody,rateLimit} from './security.mjs';
import {uuid,fail} from './validation.mjs';
import {operationSettings,serviceOperationsPreview} from './service-operation-access.mjs';
import {closeServiceOperation,previewServiceClosure,serviceClosureContext} from './service-closure.mjs';
import {claimServiceContact,createContactLink,serviceClients,serviceClientDetail,saveServiceClient,serviceCSV} from './service-crm.mjs';
import {serviceSupplies,saveServiceSupply,serviceSupplyMovement,recipeFor,saveServiceRecipe} from './service-inventory.mjs';
import {ownServiceAgenda,payServiceCommission,saveTeamRules,serviceTeam} from './service-team.mjs';
import {serviceImportTemplate,serviceImportPreview,commitServiceImport} from './service-imports.mjs';
import {dailyServiceReport,serviceReportExport} from './service-reports.mjs';

const json=value=>Response.json(value,{headers:{'Cache-Control':'private, no-store'}});
async function payload(request,limit){
  const data=await jsonBody(request,limit);
  if(!data||typeof data!=='object'||Array.isArray(data))fail('Revisá los datos del formulario.');
  return data;
}

export async function serviceWorkApi(db,request,path){
  if(!path.startsWith('services/operations/'))return null;
  if(!serviceOperationsPreview())fail('La operación de servicios está disponible en ensayo.',404);
  const name=path.slice('services/operations/'.length),method=request.method,key=method+' '+name,params=new URL(request.url).searchParams;
  if(['POST claim','GET own-agenda'].includes(key)){
    const {user}=await identity(db,request,{customerOnly:true,storeData:false});
    if(!user.verified)fail('Confirmá tu cuenta para continuar.',403);
    await rateLimit(db,'service-own:'+name+':'+user.id,name==='claim'?12:60,300);
    return json(key==='POST claim'?await claimServiceContact(db,user,(await payload(request,2048)).token):await ownServiceAgenda(db,user,params));
  }
  const {user,store,role}=await session(db,request,{storeData:false});
  if(role!=='owner'||!user.verified)fail('Confirmá la cuenta de titular para administrar Servicios.',403);
  const id=store.id,settings=await operationSettings(db,id);
  const sensitive=['export','import','contact-link'].includes(name);
  await rateLimit(db,'service-operations:'+method+':'+(sensitive?name:'standard')+':'+user.id,sensitive?18:160,300);
  const input=method==='GET'?null:await payload(request,name==='import'?3e6:64000);
  if(key==='GET summary')return json(await dailyServiceReport(db,id,settings));
  if(key==='GET closure')return json(await serviceClosureContext(db,id,params.get('kind'),params.get('id')));
  if(key==='POST preview')return json(await previewServiceClosure(db,id,input));
  if(key==='POST close')return json(await closeServiceOperation(db,id,user,input));
  if(key==='GET clients')return json(await serviceClients(db,id,params));
  if(key==='GET client')return json(await serviceClientDetail(db,id,params.get('id')));
  if(key==='POST client')return json(await saveServiceClient(db,id,user,input));
  if(key==='POST contact-link')return json(await createContactLink(db,id,user,input.id));
  if(key==='GET supplies')return json(await serviceSupplies(db,id,params));
  if(key==='PUT supply')return json(await saveServiceSupply(db,id,user,input));
  if(key==='POST supply-movement')return json(await serviceSupplyMovement(db,id,user,input));
  if(key==='GET recipe'){
    const serviceId=params.get('id');
    if(!uuid(serviceId)||!(await db.query('SELECT 1 FROM deltha_service_items WHERE store_id=$1 AND id=$2',[id,serviceId])).rows.length)
      fail('Servicio no encontrado.',404);
    return json(await recipeFor(db,id,serviceId));
  }
  if(key==='PUT recipe')return json(await saveServiceRecipe(db,id,user,input));
  if(key==='GET team')return json(await serviceTeam(db,id));
  if(key==='PUT team')return json(await saveTeamRules(db,id,user,input));
  if(key==='POST commission')return json(await payServiceCommission(db,id,user,input));
  if(key==='GET export')return serviceReportExport(db,id,params);
  if(key==='GET template'){
    const kind=params.get('kind');
    return serviceCSV('plantilla-'+kind,serviceImportTemplate(kind),[]);
  }
  if(key==='POST import'){
    if(input.confirm===true)return json(await commitServiceImport(db,id,user,input));
    const {report,ready,token}=await serviceImportPreview(db,id,input);
    return json({report,ready:ready.length,token});
  }
  fail('No encontramos esa opción.',404);
}
