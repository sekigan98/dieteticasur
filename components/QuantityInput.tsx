'use client';
import {useState,type ComponentPropsWithRef} from 'react';

type Props=Omit<ComponentPropsWithRef<'input'>,'type'|'value'|'defaultValue'|'min'|'onChange'|'onBlur'> & {
 value:number;
 min:number;
 onQuantityChange:(quantity:number)=>void;
};

export default function QuantityInput({value,min,onQuantityChange,onKeyDown,...props}:Props){
 const [draft,setDraft]=useState<{text:string;quantity:number}|null>(null);
 return <input {...props} type="number" min={min} inputMode={props.inputMode||'numeric'}
  value={draft?.quantity===value?draft.text:value}
  onChange={event=>{
   const {value:text,valueAsNumber}=event.currentTarget;
   // La vista conserva el texto que se está editando. Los cálculos usan el mínimo si queda vacío.
   const quantity=text===''||valueAsNumber===0?min:valueAsNumber;
   setDraft({text,quantity});
   onQuantityChange(quantity);
  }}
  onBlur={event=>{
   const field=event.currentTarget;
   if((field.value===''||field.valueAsNumber===0)&&value!==min)onQuantityChange(min);
   setDraft(null);
  }}
  onKeyDown={event=>{
   const field=event.currentTarget;
   if(event.key==='Enter'&&(field.value===''||min>0&&field.valueAsNumber===0)){
    event.preventDefault();
    field.blur();
   }
   onKeyDown?.(event);
  }}/>;
}
