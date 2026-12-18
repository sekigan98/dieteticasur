import {cyclePrice} from '../lib/billing.mjs';
import {planById,TRIAL_DAYS} from '../lib/plans.mjs';
import {money} from '../lib/shop.mjs';

export type PlanSelection={planId:string;billingCycle:string}|null;

export default function SignupPlanNotice({selection}:{selection:PlanSelection}){
 const plan=planById(selection?.planId);
 if(!plan||!selection)return null;
 if(plan.id==='esencial'&&selection.billingCycle==='monthly')return <p className="alert info">Probá Esencial {TRIAL_DAYS} días sin tarjeta.</p>;
 const annual=selection.billingCycle==='annual';
 return <p className="alert info"><strong>{plan.name} · {money(cyclePrice(plan,selection.billingCycle))} por {annual?'año':'mes'}.</strong>
  {' '}Creá tu cuenta y confirmá el abono desde Plan y pagos. Durante la prueba tenés acceso a Esencial.</p>;
}
