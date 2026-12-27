'use client';
import AutoPrinterSettings from './AutoPrinterSettings';
import PrinterSettings from './PrinterSettings';

export default function TicketPrinterPanel(){
 return <div className="ticket-printer-panel">
  <AutoPrinterSettings/>
  <details className="printer-browser-option">
   <summary>Impresión desde el navegador (opcional)</summary>
   <p>Usá esta alternativa para elegir la impresora en el cuadro del navegador o guardar un PDF. La impresión automática se configura arriba con la aplicación de Windows.</p>
   <PrinterSettings compact/>
  </details>
 </div>;
}
