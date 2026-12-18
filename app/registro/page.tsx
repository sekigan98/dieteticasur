import AuthForm from '../../components/AuthForm';
import {billingSelection} from '../../lib/billing.mjs';
import {servicesSignupPreview} from '../../lib/server/business-profile.mjs';
export const dynamic='force-dynamic';
export const metadata={title:'Crear mi tienda'};
export default async function Page({searchParams}:{searchParams:Promise<{plan?:string|string[];ciclo?:string|string[]}>}){
 const {plan,ciclo}=await searchParams;
 return <AuthForm mode="register" selection={billingSelection(plan,ciclo==='anual'?'annual':'monthly')}
  servicesPreview={servicesSignupPreview()} shopDomain={process.env.ROOT_DOMAIN||'deltha.com.ar'}/>;
}
