import Welcome from '../../components/Welcome';
import {billingSelection} from '../../lib/billing.mjs';
import {servicesSignupPreview} from '../../lib/server/business-profile.mjs';
import {rootDomain} from '../../lib/urls.mjs';

export const dynamic='force-dynamic';
export const metadata={title:'Creá tu tienda',robots:{index:false,follow:false}};
export default async function Page({searchParams}:{searchParams:Promise<{plan?:string|string[];ciclo?:string|string[]}>}){
 const {plan,ciclo}=await searchParams;
 return <Welcome domain={rootDomain()||'deltha.com.ar'} servicesPreview={servicesSignupPreview()}
  selection={billingSelection(plan,ciclo==='anual'?'annual':'monthly')}/>;
}
