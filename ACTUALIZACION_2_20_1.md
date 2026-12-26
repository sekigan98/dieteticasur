# Dietética Sur 2.20.1 · Fiados separados de las ventas

Este ZIP reemplaza al 2.20.0. Contiene únicamente archivos nuevos o modificados sobre la versión completa 2.19.1 e incluye también las funciones y mejoras visuales de 2.20.0. Puede aplicarse sobre 2.19.1 o sobre 2.20.0 conservando las demás carpetas del proyecto.

No se agregan variables de entorno ni se modifican certificados o claves de ARCA.

## Cómo cargar un fiado

1. Entrá a **Fiados** desde el menú principal del panel. También sigue disponible en **Gestión del local → Fiados**.
2. Tocá **Nuevo fiado**.
3. Escribí el nombre del cliente, teléfono opcional, fecha de entrega y productos con sus gramos o unidades. También podés elegir un cliente guardado. El contacto se conserva para futuras operaciones.
4. Revisá el **total adeudado** y guardá.

Guardar el fiado crea la deuda en esa sección: no genera una venta, no abre ARCA y no agrega un ingreso en Movimientos. Se guarda el detalle y su precio, para que un aumento posterior no cambie lo que se había acordado.

El stock de los productos se descuenta en este momento porque ya se entregaron al cliente. Cobrar el fiado no vuelve a descontarlo. Un fiado sin abonos puede anularse con confirmación y devolución de su stock, siempre que no tenga una situación fiscal anterior que lo impida.

**Registrar venta ya no ofrece «Dejar fiado».** Las ventas comunes conservan su cobro habitual y su opción de facturar.

## Abonos parciales

Desde la cuenta, tocá **Cobrar / registrar abono**. Indicá fecha real, importe recibido y medio de pago.

Si queda saldo, se guarda el abono, se reduce la deuda y aparece un recibo de ese cobro en Movimientos. Todavía no se genera la venta ni se ofrece facturar el total. El historial conserva cada pago.

## Cuando termina de pagar

Al ingresar el saldo completo, el botón dice **Cobrar saldo y registrar venta**. Al confirmarlo:

- El fiado queda saldado.
- Se registra una única venta por el total acordado, con los productos y sus precios originales.
- Aparece la misma elección de facturación de las ventas: podés emitir la Factura C o elegir **Ahora no** y usar el comprobante no fiscal.
- La venta queda disponible en **Ventas y gastos → Movimientos**.
- En el fiado saldado quedan los accesos **Ver venta y comprobante** y **Facturar / ver factura**.

No se vuelven a sumar los abonos. Por ejemplo, si debía $3.000 y ya había abonado $1.000, el último pago de $2.000 genera una venta por $3.000, pero el resumen suma solamente los $2.000 cobrados ahora. Los $1.000 anteriores conservan su fecha y su registro. Movimientos muestra ambos importes para que se entienda la diferencia entre el total de la venta y el cobro actual.

Lo mismo aplica al efectivo de la caja y a las comisiones: los pagos anteriores conservan sus comisiones originales, incluso si cambiaron las tasas entre un abono y otro. Si el pago final ocurre en otro año, la venta y el último ingreso se registran en ese año.

## Fiados cargados con 2.20.0

Se conserva su deuda, detalle, pagos y stock ya descontado. Los registros de deuda antiguos dejan de ofrecerse como ventas cobradas en Movimientos. Al saldar uno que todavía no tenía factura se genera la venta con el flujo nuevo, conservando sus abonos.

Si un fiado antiguo **ya tenía una factura autorizada en Producción**, se conserva ese documento y se completa su cobro sin generar otra venta ni otra factura. Queda el acceso a la factura anterior. Un intento fiscal pendiente debe resolverse antes de continuar el cobro.

Si un fiado anterior ya estaba completamente cobrado, al abrir su venta o factura el panel recupera su representación como venta sin sumar ingresos ni descontar stock. Se conserva la fecha del último abono y, si ya tenía una factura real, se reutiliza ese documento.

Las ventas en curso de la versión anterior que se habían marcado como fiadas se conservan como borradores. El panel avisa que deben cargarse desde Fiados y bloquea guardarlas accidentalmente como ventas cobradas.

## Aplicar la actualización

1. Descargá un respaldo de tu gestión antes de reemplazar archivos.
2. Extraé este ZIP conservando sus rutas y reemplazá los archivos del proyecto.
3. Publicá el proyecto con el proceso habitual de Netlify.
4. Cerrá y volvé a abrir el panel para cargar la versión nueva. Primero sincronizá cualquier venta que estuviera guardada sin conexión.

El instalador de ticketera incluido mantiene su versión 2.20.0: esta corrección no cambia la aplicación de Windows ni requiere reinstalarla si ya estaba vinculada.

## Comprobaciones

Pasaron **320 pruebas automáticas**. La compilación y el chequeo de tipos finalizaron correctamente; el lint no presenta errores y conserva advertencias de estilo del proyecto.

Se verificaron el alta sin venta, los abonos parciales, el pago completo, precios históricos, caja, comisiones, cobros entre años, recuperación de escrituras, compatibilidad con fiados anteriores y prevención de cobros duplicados. Los recorridos de interfaz incluyen 320, 390, 430 y 1440 px. No se emitieron facturas reales para probar esta actualización.
