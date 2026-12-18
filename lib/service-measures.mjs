export const supplyUnits={unit:'unidades',g:'g',ml:'ml',kg:'kg',l:'l'};

export function measuredQuantity(value,unit,base){
  if(typeof value!=='string'||value.length>17)return null;
  const [whole,fraction='']=value.trim().replace(',','.').split('.');
  const scale=unit==='kg'&&base==='g'||unit==='l'&&base==='ml'?1000:unit===base?1:0;
  if(!scale||!/^\d{1,10}$/.test(whole)||!/^\d{0,3}$/.test(fraction)||!/^\d+([.,]\d{1,3})?$/.test(value.trim()))return null;
  if(scale===1&&/[1-9]/.test(fraction))return null;
  const converted=Number(whole)*scale+(scale===1000?Number(fraction.padEnd(3,'0')):0);
  return Number.isSafeInteger(converted)&&converted<=1e9?converted:null;
}
