# Dietética Sur 2.21.0 · Compras, búsqueda y productos sin precio

Actualización incremental sobre **2.20.2**. Este ZIP contiene solo los archivos nuevos o modificados de esta entrega. Reemplazalos conservando sus rutas y mantené los demás archivos del proyecto. No agrega variables de entorno, no cambia certificados de ARCA y no requiere reinstalar la ticketera de Windows.

## Buscar y sumar artículos

En **Gestión del local → Compras**, elegí el proveedor y escribí en **Buscar producto para la compra**. Las coincidencias aparecen directamente debajo, con un botón para agregar cada artículo. La búsqueda ignora tildes y permite escribir las palabras en otro orden.

- Tocá el artículo para agregarlo o presioná Enter para sumar la primera coincidencia que todavía no está en la compra.
- El último agregado queda primero y se abre su campo de cantidad. Se mantienen los demás artículos y sus cantidades y costos.
- Un artículo ya agregado se marca como tal para evitar filas duplicadas del mismo stock.
- Las variantes con existencias independientes aparecen por separado. Las presentaciones con stock compartido se reciben una sola vez; por ejemplo, los huevos se cuentan por unidades individuales.
- Si el producto existe sin control de stock, aparece un aviso para activarlo desde Productos antes de recibirlo.

## Crear un producto desde la compra

Tocá **Nuevo producto**, o **Crear «nombre»** debajo de una búsqueda. Completá nombre, categoría y si se vende por unidad o por peso. Para los productos por peso, elegí la base de gramos del precio.

El **precio al público es opcional** en este paso:

- Si lo ingresás, se guarda ese precio de venta.
- Si lo dejás vacío, el producto queda **pendiente de precio y oculto en la tienda**. Se puede recibir su mercadería igualmente.
- Un precio escrito en cero no se acepta como precio de venta; dejá el campo vacío para completarlo después.

Al tocar **Guardar y agregar**, la ficha se guarda y se suma a la misma compra. No se pierde proveedor, fecha, notas ni lo que ya cargaste. **Volver sin crear** cierra la ventana sin alterar esos datos.

Crear la ficha no recibe mercadería ni genera un gasto: las cantidades y el costo se registran al guardar la compra. Si finalmente no recibís esa compra, la ficha creada sigue disponible en Productos para editarla o eliminarla.

El costo total de la línea es lo que pagás al proveedor y se mantiene separado del precio de venta al público. Si ya pagaste la compra, genera un único gasto; si el pago queda pendiente, el gasto se registra al pagarlo.

## Aviso de precio pendiente

En **Productos** aparece un aviso con los nombres de los artículos que necesitan precio y el botón **Colocar precio** para cada uno. También podés usar **Ver pendientes** o **Solo sin precio** para filtrarlos. La tabla muestra **Precio pendiente** y permite abrir su edición, en lugar de ofrecer publicarlo a $0.

El aviso se conserva al cerrar o recargar el panel porque forma parte de la ficha guardada. Estos productos no aparecen en la tienda, no se pueden sumar a ventas o pedidos y no salen en el catálogo exportable de Uber Eats mientras estén pendientes.

Para completarlo:

1. Terminá de guardar la compra que estés cargando y entrá a **Productos**.
2. Tocá **Colocar precio** en el artículo pendiente.
3. Ingresá el precio y revisá la base de gramos o unidades.
4. Se activa **Disponible para pedir** al ingresar un precio válido. Podés desmarcarlo si preferís mantenerlo oculto.
5. Aplicá al borrador y guardá el catálogo con su revisión habitual.

Completar el precio quita el aviso y conserva las cantidades recibidas, incluso si el stock cambió desde otro dispositivo durante la edición. No se agrega otro gasto ni otra entrada de mercadería.

## Aplicar y verificar

Reemplazá los archivos sobre la versión 2.20.2 y publicá la web mediante el procedimiento habitual. Cerrá y volvé a abrir el panel para cargar la versión nueva. No reemplaces datos de productos ni archivos privados fuera del ZIP.

Las pruebas cubren el alta sin precio, exclusión de la tienda y las ventas, recepción de stock, pago a proveedores, precio público separado del costo, reintentos, altas concurrentes, nombres duplicados y conservación del stock al completar el precio. Las pruebas de interfaz revisan el recorrido de compra y la edición posterior en celular y PC.

Se verificaron **328 pruebas automáticas**, compilación de producción y tipos. El lint no presenta errores y mantiene las 103 advertencias existentes. Los recorridos de interfaz incluyen 320, 390, 430 y 1440 px; se revisan búsquedas, altas, recepción, avisos, precios y ausencia de desbordes horizontales.
