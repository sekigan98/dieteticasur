export function stableJSON(value){return JSON.stringify(value,(_,item)=>item&&typeof item==='object'&&!Array.isArray(item)?Object.fromEntries(Object.keys(item).sort().map(key=>[key,item[key]])):item);}
export const sameValue=(a,b)=>stableJSON(a)===stableJSON(b);
export function financeTarget(state,command){
 if(command.action==='settings')return state.settings;
 if(command.action==='summary')return state.monthlySales[command.summary?.month]||null;
 if(command.action==='monthSource')return state.monthSources[command.month]||null;
 if(command.action==='budget')return state.budgets.find(row=>row.month===command.budget?.month&&row.category===command.budget?.category)||null;
 return undefined;
}
const plain=value=>value&&typeof value==='object'&&!Array.isArray(value);
const fieldNames={priceCents:'precio',stockQuantity:'stock',quantity:'cantidad',name:'nombre',description:'descripción',active:'disponibilidad',settings:'configuración',published:'publicación'};
function merge(base,local,remote,path,options={}){
 if(sameValue(local,base))return remote;
 if(sameValue(remote,base)||sameValue(local,remote))return local;
 if([base,local,remote].every(Array.isArray)&&[...base,...local,...remote].every(row=>plain(row)&&typeof row.id==='string')){
  const maps=[base,local,remote].map(rows=>new Map(rows.map(row=>[row.id,row])));
  return [...new Set([...remote,...local].map(row=>row.id))].map(id=>merge(maps[0].get(id),maps[1].get(id),maps[2].get(id),`${path} · ${maps[1].get(id)?.name||maps[2].get(id)?.name||id}`,options)).filter(row=>row!==undefined);
 }
 if([base,local,remote].every(plain))return Object.fromEntries([...new Set([...Object.keys(base),...Object.keys(local),...Object.keys(remote)])].map(key=>[key,merge(base[key],local[key],remote[key],`${path} · ${fieldNames[key]||key}`,options)]).filter(([,value])=>value!==undefined));
 if(options.conflicts)options.conflicts.push({path,local,remote});
 if(options.resolution)return options.resolution==='local'?local:remote;
 const error=new Error(`Se modificó el mismo dato desde otro dispositivo: ${path}. Tu borrador se conserva; revisá ese dato antes de guardar.`);error.code='EDIT_CONFLICT';throw error;
}
export function mergeCatalogChanges(base,local,remote,options={}){
 return {...remote,...Object.fromEntries(['products','settings','categories','published'].map(key=>[key,merge(base[key],local[key],remote[key],key==='products'?'Productos':fieldNames[key]||'Categorías',options)]))};
}
export function reviewCatalogChanges(base,local,remote){
 const conflicts=[];mergeCatalogChanges(base,local,remote,{conflicts,resolution:'remote'});return conflicts;
}
