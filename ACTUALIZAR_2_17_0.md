# Dietética Sur 2.17.0 — Lectora, reservas y leyendas de pago

Este parche se aplica sobre la versión **2.16.0**. Contiene únicamente archivos nuevos o modificados; no es el proyecto completo.

## Actualizar

1. Conservá una copia del código actual.
2. Copiá el contenido de la carpeta `dietetica-sur` del ZIP sobre la raíz de tu proyecto, respetando las rutas y reemplazando los archivos incluidos.
3. Subí esos cambios al repositorio conectado con Netlify y esperá a que termine el despliegue.
4. Recargá la tienda y `/admin`. Terminá antes cualquier venta que tengas abierta en una pestaña anterior.

No se agregan dependencias, variables de entorno ni servicios. Se mantienen los datos guardados en Netlify. El parche no incluye datos de las pruebas ni credenciales.

## Lectora de códigos

Usá una lectora USB o Bluetooth que funcione como teclado y termine cada lectura con **Enter**. La primera lectura desde el panel abre una venta y agrega el producto. Las siguientes lecturas acumulan cantidades en esa misma venta.

- Por unidad agrega una unidad de la presentación; por peso agrega la base de gramos del producto, que después podés corregir.
- El código conserva sus ceros iniciales. Cada variante debe tener su propio código para identificarla sin ambigüedad. Un código de un producto con varias presentaciones pide elegir la presentación manualmente.
- Si no existe, aparece **“Producto no encontrado, ¿querés añadirlo?”**. Elegí **Sí, añadir producto**, completá sus datos y su precio y pulsá **Guardar producto y volver a la venta**. Ese producto se guarda en el servidor y se suma a la venta que tenías abierta.
- Cerrar el alta o volver desde la confirmación conserva el carrito de venta. Los códigos de productos ocultos avisan que hay que habilitarlos; no crean duplicados.
- El alta guarda sólo ese producto. Si había otros cambios sin guardar en el catálogo, se conserva ese borrador y se avisa que hay que exportarlo y recargar antes de publicarlo.

La detección automática funciona con el panel libre, sin estar escribiendo en un campo ni tener otra operación modal abierta. Reconoce ráfagas rápidas de 4 a 64 caracteres. Para códigos más cortos, una lectora con demoras configuradas o mientras editás campos, usá **Registrar venta → Usar lectora de códigos** y escaneá en **Código**. El buscador de códigos del catálogo conserva su función de editar productos.

Se comprobó la entrada de teclado en el navegador; no se probó una lectora física en esta máquina.

## Reserva opcional de stock

En **Tienda y entregas → Pedidos, pagos y entregas**, marcá **Reservar stock al recibir pedidos de la web** y guardá el catálogo. Empieza desactivado para catálogos que todavía no tienen esa opción.

Sólo aparta cantidades de productos con control de stock. Para los huevos se usan las unidades individuales compartidas: una docena reserva 12 huevos; un maple, su conversión configurada.

La reserva se genera al guardar el pedido web, **antes de abrir WhatsApp**. Mientras está pendiente, otras ventas y pedidos sólo pueden utilizar las existencias restantes. La reserva no registra ingresos ni cobra dinero.

- **Confirmar cobro y venta:** registra la venta y descuenta las existencias físicas una sola vez, liberando su reserva en la misma operación.
- **Rechazar:** libera lo apartado sin descontar existencias físicas. También sirve para cancelar un pedido que no se concretó.
- **Desactivar la opción:** afecta a los pedidos nuevos; no libera reservas anteriores.

En **Stock** se distinguen existencias físicas, cantidades reservadas y disponibilidad para vender. Los campos de cantidad modifican el stock físico. No se permite reducirlo por debajo de lo reservado ni eliminar o cambiar la conversión de una presentación reservada.

Las reservas **no vencen automáticamente**. Revisá los pendientes, incluyendo meses anteriores, y rechazá los abandonados para que no bloqueen stock. Si cambia el precio de un pedido pendiente, la confirmación solicita revisión: coordiná con el cliente y rechazá/rearmá el pedido si corresponde. Los lotes vencidos no suman disponibilidad.

## Leyenda de cada medio de pago

En la misma sección, debajo de los medios de pago, completá **Leyenda para [medio] (opcional)**. Por ejemplo:

> Se abona en el momento de recepcionar el envío o recibir el pedido.

Guardá el catálogo. El texto aparece al seleccionar ese medio en el carrito, queda guardado en el pedido y se incluye en el mensaje de WhatsApp. No modifica importes ni registra un cobro. Podés dejarlo vacío o escribir una leyenda diferente para cada medio.

## Verificación

- 159 pruebas automatizadas aprobadas y compilación de producción correcta.
- Pruebas de pedidos simultáneos, reintentos, confirmaciones concurrentes y recuperación de escrituras interrumpidas, sin repetir reservas ni descuentos.
- Stock compartido, gramos, presentaciones separadas, huevos y lotes vigentes/vencidos.
- Navegador: escaneo automático, acumulación, alta de un código nuevo, retorno al carrito, cancelación conservando cantidades y leyenda de pago visible.
- Panel probado a 320 y 390 píxeles con datos locales de prueba.

El manifiesto adjunto enumera los archivos del parche y sus hashes SHA-256. No hay archivos para eliminar.
