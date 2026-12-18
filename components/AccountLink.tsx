'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {billingSelection,billingSelectionParams,billingPanelURL} from '../lib/billing.mjs';
type Account={authenticated:boolean;panel?:string;hasStore?:boolean};
let pending:Promise<Account>|null=null;
export function usePublicAccount(){const [account,setAccount]=useState<Account|null>(null);useEffect(()=>{pending??=fetch('/api/auth/context',{cache:'no-store'}).then(r=>r.ok?r.json():{authenticated:false}).catch(()=>({authenticated:false}));let live=true;pending.then(value=>{if(live)setAccount(value);});return()=>{live=false;};},[]);return account;}
export default function AccountLink({children,className,mode='create',plan,billingCycle}:{children:React.ReactNode;className?:string;mode?:'create'|'account'|'plan';plan?:string;billingCycle?:string}){
 const account=usePublicAccount(),logged=account?.authenticated,panel=account?.panel||'/panel';
 const selection=billingSelection(plan,billingCycle),params=billingSelectionParams(selection);
 const href=logged?mode==='plan'&&account?.hasStore?billingPanelURL(selection):panel:mode==='account'?'/ingresar':'/registro'+(params.size?'?'+params:'');
 return <Link className={className} href={href}>{logged?(mode==='plan'&&account?.hasStore?'Ver mi plan y pagar':'Ir a mi cuenta'):children}</Link>;
}
