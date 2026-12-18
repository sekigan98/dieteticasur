import {servicesPreview,serviceSettings} from './business-profile.mjs';
import {fail} from './validation.mjs';

export const serviceOperationsPreview=()=>servicesPreview()&&process.env.DELTHA_SERVICE_OPERATIONS_PREVIEW==='true';

export async function operationSettings(db,storeId){
  if(!serviceOperationsPreview())fail('El cierre operativo todavía está en ensayo.',404);
  const settings=await serviceSettings(db,storeId);
  if(!settings.registered)fail('Servicios todavía no está habilitado para este negocio.',403);
  return settings;
}
