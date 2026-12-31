import type {FiscalInvoice} from '../lib/fiscal-types';

export default function FiscalStatus({status,environment}:{status:FiscalInvoice['status'];environment?:FiscalInvoice['environment']}){
 const label={authorized:'Confirmada',pending:'Pendiente',rejected:'Rechazada'}[status];
 return <span className={`fiscal-status fiscal-status-${status}`}><span aria-hidden="true">{{authorized:'✓',pending:'◷',rejected:'!'}[status]}</span>{label}{environment==='homologation'&&' · Prueba'}</span>;
}
