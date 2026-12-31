# Dietética Sur 2.24.0

Este paquete contiene solamente los archivos nuevos y modificados respecto de la versión 2.23.1 del repositorio, revisión a2082ea. No hay archivos para eliminar ni variables nuevas que configurar.

## Cómo actualizar

1. Descomprimí el ZIP en la raíz del proyecto y reemplazá los archivos incluidos, conservando sus carpetas.
2. Subí estos cambios a tu repositorio de GitHub. Netlify volverá a construir y publicar la web con su configuración habitual.
3. Al terminar el despliegue, recargá el panel. Si lo tenés abierto en varios dispositivos, actualizalos también.

El catálogo, los pedidos y los movimientos guardados se conservan. La aplicación de Windows de la ticketera no necesita reinstalarse por esta actualización.

## Facturación ARCA

- **Pendiente:** se conserva el número y los datos originales. “Consultar estado en ARCA” solamente consulta; no envía una autorización nueva. Si todavía no hay resultado, se puede consultar de nuevo o reenviar explícitamente el mismo comprobante.
- **Rechazada:** se muestra el motivo informado por ARCA y se permite revisar los datos y reintentar. Un rechazo no se presenta como una factura confirmada.
- **Confirmada:** conserva su CAE y las opciones de descarga e impresión. Volver a consultar la venta recupera esa factura, sin emitir otra.
- El historial admite filtros por estado, ambiente y fechas. Los intentos pendientes o rechazados tienen detalle y acceso a revisión; el PDF fiscal corresponde a las facturas autorizadas.
- Movimientos muestra los estados y permite revisar rechazos sin bloquear la edición de una venta que todavía no tiene autorización ni una operación pendiente de recuperación.
- Se mantiene Factura C y consumidor final como opción habitual de Dietética Sur.

Los rechazos anteriores que no tenían índice se incorporan al consultar la venta correspondiente. Los intentos nuevos se indexan desde su creación. No se emitieron facturas reales durante las pruebas de esta entrega.

## Ventas en curso

Abrir y cerrar un formulario vacío no genera otra venta pendiente. Los borradores vacíos anteriores se ocultan del listado. Se conservan las ventas que tienen productos o importes ingresados, y cualquier operación enviada cuyo resultado todavía necesite recuperación.

Los borradores siguen siendo propios de cada navegador y dispositivo. Este cambio no elimina movimientos contables guardados.

## Venta interna con stock insuficiente

Registrar una venta desde el panel permite superar el stock cargado. Antes de confirmar se muestra la diferencia y, al guardar, se incorpora y consume únicamente esa cantidad adicional. El movimiento conserva un detalle interno en “Stock adicional registrado”. Así el stock disponible no queda negativo y no se consumen las existencias reservadas para otros pedidos.

La diferencia no se agrega a la factura o al ticket del cliente. Los pedidos de la tienda conservan sus controles de disponibilidad. Esta función supone que la mercadería vendida existe físicamente: los recuentos periódicos siguen siendo necesarios.

## Compras a proveedores

Al buscar un artículo existente sin control de stock, aparece **Activar stock y agregar**. Se puede elegir stock en gramos o unidades y, si tiene variantes, existencias separadas o compartidas con sus consumos por presentación. Para huevos compartidos, por ejemplo: docena 12 y maple 30, recibiendo cantidades por huevo.

La configuración se prepara dentro de la compra y se aplica al recibirla, junto con la cantidad y el costo. El producto conserva su precio al público y las existencias anteriores que ya estuvieran registradas con la misma configuración. Si había mercadería física sin cargar, debe incluirse en un recuento para que el saldo sea correcto.

Reintentar una compra guardada no duplica la recepción. Las compras simultáneas se acumulan y una interrupción se recupera con el mismo identificador. El gasto sigue registrándose al pagar la compra, sin volver a sumar el stock.

## Validación

Pruebas de lógica y API para los tres estados fiscales, recuperación sin duplicar autorización, borradores, stock adicional, reservas de pedidos, huevos, variantes, compras simultáneas y recuperación de escrituras interrumpidas. Compilación de producción y TypeScript correctos. ESLint sin errores; conserva las advertencias que ya tenía el proyecto.

Revisión en navegador con tamaños de 320, 390, 768 y 1440 píxeles: registro de venta, pausa y recuperación, compra que activa stock, estados en movimientos e historial fiscal. La comprobación visual utiliza Chromium con simulación móvil; no reemplaza una prueba en un iPhone físico.
