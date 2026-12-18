import {planById} from './plans.mjs';
export const ANNUAL_DISCOUNT_PERCENT=30;
export function cycleMonths(cycle='monthly'){if(!['monthly','annual'].includes(cycle))throw Error('Elegí pago mensual o anual.');return cycle==='annual'?12:1;}
export function cyclePrice(plan,cycle='monthly'){cycleMonths(cycle);return cycle==='annual'?Math.round(plan.priceCents*12*70/100):plan.priceCents;}
export function billingSelection(planId,billingCycle){
 return planById(planId)?{planId,billingCycle:billingCycle==='annual'?'annual':'monthly'}:null;
}
export function billingSelectionParams(selection){
 const params=new URLSearchParams();
 if(selection){
  params.set('plan',selection.planId);
  params.set('ciclo',selection.billingCycle==='annual'?'anual':'mensual');
 }
 return params;
}
export function billingPanelURL(selection){
 const params=billingSelectionParams(selection);
 params.set('seccion','billing');
 return '/panel?'+params;
}
export function newStoreURL(selection){
 return selection&&(selection.planId!=='esencial'||selection.billingCycle==='annual')?billingPanelURL(selection):'/panel';
}
export function cycleEnd(date,months=1){const d=new Date(date),day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+months);d.setUTCDate(Math.min(day,new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate()));return d.toISOString();}
export const planRank=id=>['esencial','impulso','expansion'].indexOf(id);
export function proratedUpgrade({fromPlanId,toPlanId,periodStart,periodEnd,now=new Date(),oldPriceCents,newPriceCents,oldListCents=oldPriceCents,newListCents=newPriceCents}){
 if(!planById(fromPlanId)||!planById(toPlanId)||planRank(toPlanId)<=planRank(fromPlanId))throw Error('Elegí un plan superior al que tenés activo.');
 const start=new Date(periodStart).getTime(),end=new Date(periodEnd).getTime(),at=new Date(now).getTime(),total=end-start,left=end-at;
 if(![start,end,at].every(Number.isFinite)||total<=0||at<start||left<=0)throw Error('El período pagado ya no admite un cambio inmediato.');
 for(const value of [oldPriceCents,newPriceCents,oldListCents,newListCents])if(!Number.isSafeInteger(value)||value<1)throw Error('El precio del período no es válido.');
 const fraction=price=>Number(BigInt(price)*BigInt(left)/BigInt(total)),creditCents=fraction(oldPriceCents),remainingPriceCents=fraction(newPriceCents),amountCents=remainingPriceCents-creditCents,listPriceCents=fraction(newListCents)-fraction(oldListCents);
 if(amountCents<1||listPriceCents<1)throw Error('La diferencia no admite un cobro proporcional.');
 return{creditCents,remainingPriceCents,amountCents,listPriceCents,remainingDays:Math.round(left/86400000*100)/100,totalDays:total/86400000,asOf:new Date(at).toISOString(),periodEnd:new Date(end).toISOString()};
}
