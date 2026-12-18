import {notFound} from 'next/navigation';
import {ConnectServiceContact} from '../../components/ServicePersonal';
import {serviceOperationsPreview} from '../../lib/server/service-operation-access.mjs';
export const dynamic='force-dynamic';
export const metadata={title:'Vincular mi ficha',robots:{index:false,follow:false},referrer:'no-referrer'};
export default function Page(){if(!serviceOperationsPreview())notFound();return <ConnectServiceContact/>;}
