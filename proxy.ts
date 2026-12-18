import {NextResponse,type NextRequest} from 'next/server';
import {rootDomain,hostStore,storeURL,platformURL,validStoreSlug,tenantPathAllowed,isPlatformHost} from './lib/urls.mjs';
const platformPages=/^\/(?:tiendas|mis-turnos|mis-consultas|mis-avisos|agenda-profesional|vincular-cliente|consultar|reservar|registro|ingresar|recuperar|restablecer|panel|agente|agentes|operador|como-usar|terminos|privacidad|condiciones-agentes|baja|arrepentimiento)(?:\/|$)/;
export function proxy(request:NextRequest){
 const root=rootDomain(),host=(request.headers.get('host')||'').split(':')[0].toLowerCase(),path=request.nextUrl.pathname;
 const headers=new Headers(request.headers);headers.delete('x-deltha-store');headers.delete('x-deltha-custom-host');
 if(path==='/api/health')return NextResponse.next({request:{headers}});
 if(root&&host==='www.'+root)return NextResponse.redirect(new URL(path+request.nextUrl.search,platformURL()),308);
 const tenant=hostStore(host);
 if(tenant===false)return new NextResponse('Tienda no encontrada',{status:404});
 if(tenant){
  if(!tenantPathAllowed(path,tenant,request.method)){
   if(['GET','HEAD'].includes(request.method)&&platformPages.test(path))return NextResponse.redirect(new URL(path+request.nextUrl.search,platformURL()),307);
   return new NextResponse('Página no encontrada',{status:404});
  }
  headers.set('x-deltha-store',tenant);
  return NextResponse.next({request:{headers}});
 }
 if(!isPlatformHost(host)){
  if(process.env.CUSTOM_DOMAINS_ENABLED!=='true')return new NextResponse('Página no encontrada',{status:404});
  if((path==='/'||path==='/reservas')&&['GET','HEAD'].includes(request.method)){headers.set('x-deltha-custom-host',host);return NextResponse.next({request:{headers}});}
  if(/^\/api\/(?:public\/|media\/)/.test(path)||['GET','HEAD'].includes(request.method)&&(/^\/(?:brand|samples|_next)\//.test(path)||['/favicon.ico','/icon.png','/apple-icon.png','/robots.txt'].includes(path)))return NextResponse.next({request:{headers}});
  return new NextResponse('Página no encontrada',{status:404});
 }
 if(path==='/dominio'||path.startsWith('/dominio/'))return new NextResponse('Página no encontrada',{status:404});
 const legacy=path.match(/^\/tienda\/([^/]+)\/?$/);
 if(root&&legacy&&validStoreSlug(legacy[1])&&['GET','HEAD'].includes(request.method))return NextResponse.redirect(new URL(request.nextUrl.search,storeURL(legacy[1])),308);
 return NextResponse.next({request:{headers}});
}
export const config={matcher:['/((?!_next/static|_next/image).*)']};
