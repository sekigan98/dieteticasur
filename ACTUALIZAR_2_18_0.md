# Dietética Sur 2.18.0 — Pedidos editables y PDF actualizado

Parche para aplicar sobre **2.17.0**. Incluye únicamente archivos nuevos y modificados.

## Instalación

1. Conservá una copia del código actual.
2. Copiá el contenido de la carpeta `dietetica-sur` del ZIP sobre la raíz del proyecto, respetando las rutas y reemplazando los archivos incluidos.
3. Subí los cambios al repositorio conectado a Netlify y esperá el despliegue completo.
4. Recargá la tienda y `/admin`. Terminá antes los formularios que estuvieran abiertos en pestañas anteriores.

No se agregan variables de entorno, dependencias ni servicios. No hay archivos para eliminar. Se conservan los datos guardados.

## Editar un pedido

En **Pedidos**, buscá un pedido **Por confirmar** y pulsá **Editar o agregar productos**.

- Cambiá gramos o unidades. Se admiten gramos enteros exactos, por ejemplo 237 g, aunque el catálogo del cliente use incrementos de 50 g.
- Quitá productos sin stock o que no se vayan a preparar.
- Agregá productos y variantes guardados en el catálogo, mediante el buscador, las categorías o el campo de la lectora.
- Podés editar las aclaraciones que verá el cliente en el PDF.

La referencia y los datos de entrega se conservan. **Al editar se aplican los precios y presentaciones actuales a todo el pedido**, incluyendo los artículos que ya estaban. Se muestran el total anterior y el nuevo, y una advertencia si cambió un precio o presentación. Revisá las cantidades y marcá la confirmación de revisión antes de guardar.

Si el catálogo cambia mientras editás, usá **Actualizar precios y stock**: conserva los productos y cantidades en edición y actualiza sus precios. Un producto eliminado u oculto puede quitarse del pedido; no se permite confirmar una edición que todavía lo incluya.

**Cancelar cambios** cierra la edición y conserva la versión guardada. Si quitaste todos los artículos, dejá al menos uno o cerrá la edición y rechazá el pedido para liberar su stock.

## Guardar, reservar y confirmar

**Guardar cambios** actualiza el mismo pedido. **Guardar y ver PDF** además abre su detalle para compartirlo con el cliente.

Si el pedido tiene reserva de stock, se reemplaza por la de las nuevas cantidades: las reducciones liberan disponibilidad y los agregados se verifican contra el stock libre, sin bloquear al pedido por su propia reserva. Las reservas de otros pedidos se respetan. La edición no descuenta existencias físicas ni registra ingresos.

Después de coordinar el total con el cliente y recibir el pago, usá **Confirmar cobro y venta**. Se registra una sola venta con el detalle actualizado y se descuenta el stock una sola vez.

Los pedidos en proceso de confirmación, confirmados o rechazados no se editan desde esta pantalla. Si alguien modifica un pedido desde otro dispositivo, una edición anterior no puede sobrescribirlo y una confirmación abierta con el total anterior queda bloqueada. Cerrá esa confirmación y revisá el nuevo detalle.

Se conservan las últimas diez revisiones en **Historial de cambios**, con sus cantidades y totales anteriores. Repetir un intento de guardado tras un fallo de conexión no repite la reserva ni agrega otra revisión.

## PDF y comprobantes

- **Ver PDF del pedido** permite descargar, compartir o imprimir el pedido pendiente con el logo, la referencia, la versión, los productos, los gramos/unidades, el total, la entrega y las aclaraciones.
- El documento identifica que es un **pedido pendiente y no acredita pago**. La versión aparece también en el nombre del PDF.
- Después de confirmar la venta se abre su comprobante. Podés volver a abrirlo desde el filtro **Confirmados → Ver comprobante de venta**.
- La emisión de una factura fiscal sigue en **Facturación con ARCA**. La vista previa del pedido y el comprobante no fiscal no disparan esa emisión.

Compartir el PDF es una acción manual. Si el navegador no permite compartir archivos directamente, descargalo y adjuntalo al WhatsApp del cliente. Los mensajes ya enviados no se actualizan solos: compartí la versión corregida.

## Verificación

- **171 pruebas automatizadas aprobadas** y compilación de producción correcta.
- Edición con gramos exactos, reemplazos, agregados, precios del servidor, reservas propias y ajenas, pedidos simultáneos y reintentos tras interrupciones.
- Bloqueo de ediciones antiguas, confirmaciones desactualizadas y cambios durante una venta en proceso.
- Navegador: pedido de 200 g corregido a 237 g, producto quitado, variante agregada, PDF actualizado y venta confirmada con el mismo total.
- Panel probado a **320 y 390 píxeles**, incluyendo guardar y cancelar cambios sin modificar la versión guardada.
- PDF real con logo generado, texto extraído y presentación revisada.

El ZIP excluye credenciales, datos de prueba, cachés y archivos compilados. El manifiesto adjunto enumera sus archivos y hashes SHA-256.
