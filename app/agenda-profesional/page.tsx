import {notFound} from 'next/navigation';
import {ProfessionalAgenda} from '../../components/ServicePersonal';
import {serviceOperationsPreview} from '../../lib/server/service-operation-access.mjs';
export const dynamic='force-dynamic';
export const metadata={title:'Mi agenda profesional',robots:{index:false,follow:false}};
export default function Page(){if(!serviceOperationsPreview())notFound();return <ProfessionalAgenda/>;}
