# Actualización 2.10.0: importe manual y firma del sitio

## Actualizar la web actual

1. Extraé el ZIP y copiá los archivos de `dietetica-sur/` sobre el proyecto existente, respetando las carpetas y reemplazando los coincidentes. **No borres el resto del proyecto.** Subí los archivos a GitHub; no subas el ZIP como un archivo. `package.json` y el `netlify.toml` existente deben quedar en la raíz del repositorio.
2. Conservá las variables `ADMIN_PASSWORD` y `ADMIN_SESSION_SECRET` que ya configuraste en Netlify, con ámbito **Functions**. Esta actualización no necesita variables nuevas.
3. Ejecutá un deploy completo desde GitHub/Netlify. Además del sitio se deben publicar las funciones; no alcanza con subir solamente `out`.
4. Recargá `/admin/`, entrá a **Ventas y gastos** y abrí **Registrar venta → Con productos**. Usá **Agregar Producto pesable** para ingresar un importe libre. La firma aparece al recargar la tienda pública.

Al actualizar el mismo proyecto Netlify se conservan los productos, fotos y registros privados. **El deploy no vacía la gestión.** Si ya importaste las planillas en 2.1, no hace falta volver a importarlas. Los originales XLSX y los importes del negocio no están incluidos en este ZIP.

## Aplicar el parche 2.10.0 sobre 2.9.1

Este ZIP contiene **solo archivos nuevos y modificados respecto de 2.9.1**. Copiá `dietetica-sur/` sobre la raíz del proyecto existente, respetando las carpetas y reemplazando los archivos coincidentes. **No borres el resto del proyecto.** Subí los cambios al mismo repositorio y desplegá en el mismo Netlify, incluyendo las funciones. Conservá las variables existentes. No hay dependencias nuevas ni migraciones que ejecutar. `ARCHIVOS_2_10_0.json` enumera los archivos con sus hashes.

### Registrar un importe exacto

1. Abrí **Registrar venta → Con productos**.
2. Tocá **Agregar Producto pesable**.
3. Dejá ese nombre o escribí un concepto claro, como **Cobro de fiado**.
4. Ingresá el importe final, por ejemplo **5.023,45**, y tocá **Sumar a la venta**.
5. Revisá el total y el medio de pago; guardá el movimiento o elegí **Guardar y ver comprobante**.

También puede combinarse con productos reales: una línea de $23 completa una venta de $5.000 para cobrar $5.023. El concepto y el importe de las líneas manuales se pueden corregir en la fila. Si abrís una carga manual y no querés usarla, tocá **Cancelar importe manual** antes de guardar.

La línea no aparece en la tienda pública, no requiere gramos ni unidades y no modifica stock ni ranking. El importe sí integra el bruto cobrado y las comisiones del medio elegido. Aparece en el comprobante por concepto e importe, sin inventar cantidades. Se conserva al exportar CSV o restaurar un respaldo de esta versión. Las ventas mixtas mantienen el descuento de stock de sus productos reales.

El concepto debe tener entre 1 y 120 caracteres. El importe debe ser mayor que cero, admitir hasta dos decimales y no superar $1.000.000 por línea. Campos vacíos, espacios solos, importes inválidos y cargas pendientes impiden guardar.

Para el fiado que todavía no estaba registrado, podés usar el concepto **Cobro de fiado** y cargar el total exacto recibido. Si ya existiera ese ingreso en la gestión, revisá el original para no contarlo de nuevo. Esta actualización no crea un módulo de deudas o cuentas corrientes.

### Firma del pie de página

La tienda muestra **Diseño y desarrollo por Tomás Romeo**. El nombre abre **https://www.linkedin.com/in/tomasromeo/** en una pestaña nueva. La firma queda a la derecha en escritorio y a la izquierda en móvil. No modifica el logo ni el comprobante.

### Verificación y compatibilidad

90 pruebas automatizadas aprobadas y compilación de producción correcta. Se revisaron componentes reales con datos ficticios en Chrome de escritorio y en vistas de 390 px, sin desborde horizontal, con comprobantes e importes exactos. Las pruebas de API verifican sesión, persistencia, rechazo de importes manuales desde el pedido público y stock de ventas mixtas al editar/anular/restaurar. No se probaron teléfonos físicos, Safari/iOS ni un despliegue en el dominio real.

Las líneas manuales se guardan con una marca nueva en las ventas. Los datos anteriores siguen siendo compatibles con esta entrega; una versión anterior no interpreta esas líneas. Si necesitás volver atrás, descargá primero un respaldo y verificá la compatibilidad antes de restaurarlo.

## Referencia del parche anterior 2.9.1 sobre 2.9.0

Este ZIP contiene **solo archivos modificados respecto de 2.9.0**, la entrega que agregó la ficha ampliada del producto. Copiá el contenido de `dietetica-sur/` sobre la raíz del proyecto existente, respetando carpetas y reemplazando los archivos coincidentes. **No borres el resto del proyecto.** Subí esos archivos al mismo repositorio y desplegá en el mismo Netlify. No hay variables nuevas, dependencias nuevas ni cambios de datos. `ARCHIVOS_2_9_1.json` enumera los archivos y hashes de referencia.

### Borrar y reemplazar gramos o unidades

En la venta con productos, borrá el 100 o el 1 y escribí directamente, por ejemplo, 200 g o 2 unidades. El campo queda vacío mientras lo editás, sin volver a imponer el valor anterior. El subtotal y el cobro automático mantienen su funcionamiento al ingresar un valor válido.

Para guardar, cada cantidad debe estar completa y ser un entero mayor que cero, dentro de los límites existentes. Mientras un campo queda vacío o es inválido, se conserva el último cálculo válido y se impide guardar tanto el movimiento como el comprobante. No se guardan cantidades vacías ni se convierten automáticamente a cero.

Se verificó en Chrome de escritorio y en una vista móvil de 390 px con datos ficticios usando el componente real dentro de un formulario de prueba. Se revisaron borrado, reemplazo, actualización de totales, bloqueo de valores inválidos y ambos botones de guardar. No se probaron teléfonos físicos ni Safari/iOS; no se registraron ventas reales ni se desplegó sobre el dominio público.

## Aplicar el parche anterior 2.9.0 sobre 2.8.1

Este ZIP contiene **solo archivos nuevos y modificados respecto de 2.8.1**. Primero deben estar aplicadas las entregas anteriores de stock, galerías y festividades. Conservá todos los archivos existentes que no aparecen en este parche. `ARCHIVOS_2_9_0.json`, fuera de la carpeta del proyecto, enumera los archivos y sus hashes para referencia.

La nueva ficha se abre dentro de la página: descripción completa, galería grande y selección de presentación/cantidad, con cálculo y agregado al carrito. Las variantes usan sus propias fotos o, si no tienen, las del producto. La descripción es la del producto que ya cargaste en el panel; una descripción vacía no deja un bloque vacío. Los textos se muestran de forma segura como texto normal, con sus saltos de línea y emojis.

La ficha solicita la versión completa de la foto que se está viendo y usa miniaturas para recorrer las demás imágenes. La ampliación utiliza la resolución optimizada que ya está guardada; no puede recuperar detalle que no estaba en el archivo original.

Podés cerrar con la X, el botón para seguir viendo productos, Escape o tocando fuera de la ficha. No cambia el carrito ni la búsqueda. Se respetan los precios de variantes y la validación del stock compartido al sumar al pedido. No hay nuevas variables, cambios de datos ni paquetes que configurar.

Verificación: 83 pruebas automatizadas aprobadas y compilación de producción correcta. Se revisó en Chrome de escritorio y en una vista de 390 px con datos ficticios, sin desborde horizontal, incluyendo galería, variantes, lectura, teclado, stock, sumas por gramos y carrito persistente. No se probaron teléfonos físicos ni Safari/iOS. No se hizo un deploy sobre el dominio real.

## Referencia de actualizaciones anteriores

## Aplicar el parche 2.8.1 sobre 2.8

Este ZIP contiene **solo archivos modificados respecto de 2.8**. Primero tiene que estar aplicada la entrega de stock, galerías y festividades de 2.8.

Copiá el contenido de `dietetica-sur/` sobre la raíz del proyecto existente, respetando carpetas y reemplazando los archivos coincidentes. **No borres el resto del proyecto.** Subí los cambios al mismo repositorio y desplegá en el mismo Netlify. No hay variables nuevas, migración de registros ni nuevas dependencias. Recargá el administrador después del deploy. `ARCHIVOS_2_8_1.json` contiene el listado y hashes de referencia.

### Navidad y Año Nuevo

- **Navidad:** copos de nieve dibujados con seis brazos, combinados con algunos puntos lejanos, caen con movimiento lateral leve. Se usan tamaños y velocidades distintos. El logo lleva un gorrito con tonos y detalles de tela, más ramitas de pino en los extremos inferiores.
- **Año Nuevo:** estrellitas doradas de aproximadamente **2 a 4 px**, con brillo gradual y caída lenta. El logo usa pequeños destellos y trazos dorados en sus bordes.

Los adornos se integran alrededor de la marca original para conservar la lectura del nombre. Los archivos originales del logo y el comprobante permanecen iguales.

### Otras temporadas

Halloween incorpora un sombrero pequeño, luna y calabaza en los bordes, con murciélagos discretos y destellos ámbar. Pascuas tiene huevitos decorados y pétalos pastel. Primavera usa ramitas y flores pequeñas. Las fechas patrias tienen cintas celestes y blancas, escarapela y confeti fino. Cada tema se mantiene hasta cambiarlo o desactivarlo desde el panel.

### Vista previa y activación

En **Tienda y entregas**, el selector de festividad ahora está acompañado por una vista previa completa, con encabezado, logo decorado y partículas en movimiento. Esa animación se mantiene dentro de la tarjeta para no invadir el administrador.

Dejá marcado **Activar animaciones suaves** para ver los copos, estrellas o partículas. Si está desmarcado, se muestra solo el logo decorado. Seleccionar **Sin decoración** quita tanto el accesorio como los efectos. Después tocá **Guardar cambios** del catálogo para publicarlo.

La tienda limita el número de partículas y usa menos en celular. Son elementos pequeños que no interceptan toques ni bloquean botones. Si el dispositivo tiene activado **Reducir movimiento**, los efectos de partículas se ocultan y se conserva el logo decorado. No se impone ninguna fecha automática.

### Verificación de 2.8.1

- Compilación de producción y las **83 pruebas existentes** correctas. Esta revisión cambia la presentación de las festividades; no modifica el cálculo de ventas, stock, precios o comisiones.
- Vista previa revisada en Chrome, escritorio y una vista móvil de 390 px (375 px útiles): logos de todas las temporadas, nieve y estrellas. Se comprobó el desplazamiento vertical real de un copo entre observaciones.
- Se midió un ancho CSS máximo de **4 px** para las estrellas de Año Nuevo, también en móvil. Se verificó que desactivar la animación quite por completo la capa de partículas y mantenga la marca decorada.
- Se verificó ausencia de desborde horizontal en móvil y se mantuvo la regla de reducir movimiento. No se certificaron teléfonos físicos ni Safari/iOS y no se desplegó al dominio real.

## Entrega anterior: aplicar 2.8 sobre 2.7

Esta entrega contiene **solo archivos nuevos y modificados** respecto de **Dietetica_Sur_2_7_Vaciar_Carrito_COMPLETO.zip**. No es un proyecto completo para publicar desde cero.

1. Descargá un respaldo del catálogo y otro de la gestión desde tu panel actual. Conservá el mismo proyecto Netlify, sus datos y sus dos variables.
2. Copiá el contenido de la carpeta `dietetica-sur/` del ZIP sobre la raíz de tu proyecto, respetando las carpetas. Reemplazá los archivos coincidentes y agregá los nuevos. **No borres los archivos que no aparecen en el parche.**
3. Subí los cambios al repositorio conectado a Netlify y desplegá el sitio y las funciones juntos. No alcanza con subir solamente `out` ni con reemplazar solo los componentes visuales.
4. Recargá las pestañas del administrador después del deploy para usar la nueva versión. No hay variables nuevas ni hace falta reimportar productos o planillas.
5. El listado exacto y hashes de los archivos está en `ARCHIVOS_2_8.json`, fuera de la carpeta del proyecto, como referencia. No necesitás publicarlo.

### Stock: activar y cargar el disponible real

Los productos actuales quedan **Sin control de stock** hasta que lo actives. No se inventan existencias ni se colocan todos los productos como agotados al actualizar.

En **Productos → Editar → Stock**, elegí:

- **Sin control de stock:** conserva el funcionamiento anterior.
- **Un stock compartido:** el producto y sus variantes consumen de una misma cantidad.
- **Stock separado para cada variante:** cada presentación tiene su propio saldo, contado en gramos o unidades según cómo se venda esa variante.

Para los huevos, usá **stock compartido**, **Unidades individuales**, y cargá la cantidad real de huevos que hay ahora. En cada variante indicá **Unidades individuales de stock por cada presentación vendida**. Ejemplo:

| Presentación | Consumo de stock por unidad vendida |
| --- | --- |
| Media docena | 6 huevos |
| Docena | 12 huevos |
| Maple de 30 | 30 huevos |

Si tu maple tiene otra cantidad, ingresá esa cantidad real. Con 60 huevos disponibles, vender una docena deja 48; vender después un maple de 30 deja 18. El servidor suma las presentaciones del mismo producto para evitar ofrecer combinaciones que exceden ese saldo.

Para granel, elegí **Gramos** y cargá el peso disponible. Una venta de 400 g consume 400 g si el factor es 1 por cada gramo vendido. También podés tener paquetes que compartan un stock de gramos: un paquete de 200 g consume 200 unidades de ese stock. Los factores son enteros positivos; no se convierten gramos y unidades automáticamente.

En la pestaña **Stock** podés buscar productos, ver el disponible y cargar ajustes por compras, mermas o conteos físicos. Esos ajustes quedan en borrador hasta **Guardar cambios**. No agregan por sí solos un gasto o ingreso financiero.

La unidad de un saldo ya creado no se cambia de gramos a unidades ni al revés, para que las devoluciones históricas conserven su significado. Creá otra presentación/producto para cambiar de unidad de stock. El factor de conversión sí puede editarse para ventas futuras; las anteriores conservan el factor usado originalmente.

### Cuándo se descuenta y cuándo se devuelve

- Una **venta confirmada con productos** registrada desde Ventas y gastos descuenta el stock correspondiente. Las cantidades pueden repartirse entre variantes y medios de pago como antes.
- Una corrección aplica solo la diferencia. Si la venta ya descontó dos docenas y la corregís a una, se devuelven 12 huevos.
- Anular una venta devuelve **el stock que esa venta había descontado**. Restaurarla vuelve a consumirlo y se rechaza si no alcanza.
- Abrir WhatsApp no reserva ni descuenta. Tampoco registrar un total diario o una venta solo por importe: no se pueden deducir artículos a partir del total.
- Importar Excel o restaurar un respaldo financiero no descuenta el historial retroactivamente. Vaciar uno o todos los años de gestión conserva el stock físico.
- Las ventas anteriores a activar el control no se descuentan de nuevo al editarlas sin cambiar cantidades. Si aumentás una cantidad de una venta histórica, solo se consume el incremento posterior a esa base. Anularla devuelve únicamente ese incremento, si existió.

La tienda muestra el disponible por presentación y bloquea cantidades insuficientes. El servidor vuelve a comprobar el saldo vigente antes de preparar WhatsApp y antes de registrar/restaurar ventas. Preparar varios mensajes no garantiza stock para todos: el local sigue confirmando los pedidos.

El catálogo y el stock tienen controles de versión para no sobrescribir existencias con un borrador anterior a una venta. Si tenías un borrador del catálogo mientras registrabas ventas, exportalo y recargá antes de volver a guardarlo; el panel avisa y el servidor rechaza ese borrador si quedó desactualizado.

### Guardados pendientes y respaldos

La gestión y el stock se coordinan con un registro de escritura recuperable. **Si se corta la conexión, una respuesta de error puede dejar el resultado pendiente de confirmar**, no necesariamente descartado. El aviso pide actualizar antes de volver a cargar la operación. Al recuperar la conexión, la siguiente lectura termina esa operación una sola vez antes de ofrecer el saldo; las versiones impiden repetir una solicitud antigua. No cargues otra venta suponiendo que la anterior desapareció: actualizá y revisá Movimientos.

Esto también se aplica a un vaciado de gestión ya confirmado: puede terminar al recuperar conexión. El cambio de registro activo sigue siendo indivisible, sin vaciar algunos años y otros no. No borra físicamente los documentos anteriores de Netlify.

El respaldo **del catálogo** contiene las existencias actuales de los productos, conversiones y referencias de sus galerías. Restaurarlo repone esos valores al borrador: revisalos contra el stock real antes de guardar. No contiene los archivos de las fotos ni es una copia completa de Netlify Blobs.

El respaldo **financiero** contiene ventas e importes; restaurarlo no restaura ni recalcula el stock físico, ni reactiva los descuentos de stock del archivo. Después de una restauración revisá existencias reales en Stock. Los movimientos restaurados se tratan como historial previo a ese control para evitar descuentos/devoluciones duplicados. Los saldos de presentaciones retiradas se conservan internamente para permitir devoluciones de ventas ya registradas.

### Galerías de productos y variantes

En Editar producto, **Fotos del producto** permite seleccionar varios archivos con **Agregar fotos**. Cada variante tiene su propia sección de fotos. Hasta **8 fotos por galería**, con los mismos límites por imagen: original hasta 12 MB; WebP final hasta 1200 px por lado y 600 KB, más miniatura de hasta 480 px validada en servidor.

La primera foto es portada. **Usar de portada** mueve otra foto al primer lugar; **Quitar foto** la saca de esa galería. También podés importar una URL HTTPS y optimizarla. Quitar una referencia no borra el archivo almacenado, para no romper respaldos.

Una variante sin fotos propias utiliza las fotos del producto. Si tiene fotos propias, su galería reemplaza la general mientras esté seleccionada. En la tienda, al elegir otra variante cambia la foto y sus miniaturas; al tocar una miniatura se muestra esa foto. Las fotos antiguas únicas se conservan como primera foto, sin tener que subirlas otra vez.

### Precio opcional de variantes y presentación del selector

**Usar el mismo importe que el precio base** permite no cargar un precio propio. Para un precio distinto, desmarcalo y completá el importe. La base de gramos y la forma de venta siguen siendo las de cada presentación, como antes.

Si el precio efectivo coincide con el base, la opción muestra **solo el nombre**, sin repetir importe ni “/100 g”. Si es distinto, la casilla **Mostrar precio en la opción cuando difiere del precio base** permite mostrarlo u ocultarlo en el selector. El precio efectivo y su base siguen visibles debajo, en el carrito y en la validación del servidor; ocultarlo en el selector no convierte el producto en gratuito ni cambia el cálculo.

### Orden de las ventas

En Movimientos se muestran primero las fechas más recientes. Dentro de un mismo día se usa la hora de creación, de más nueva a más antigua. Cuando no hay hora, se muestra primero el último registro incorporado. El historial de correcciones conserva la presentación con la última corrección arriba.

### Festividades desde el administrador

En **Tienda y entregas → Festividades en la tienda** elegí **Navidad, Año Nuevo, Halloween, Pascuas, Primavera, Fechas patrias** o **Sin decoración**. El panel muestra una vista previa del accesorio del logo. Guardá los cambios del catálogo para publicarlo.

Navidad agrega un gorrito al logo original y detalles suaves; Año Nuevo usa estrellas. Las demás opciones tienen sus propios símbolos y colores. **Activar animaciones suaves** permite dejarlos en movimiento o estáticos. No interceptan toques, no ocultan controles y respetan la preferencia del dispositivo de reducir movimiento. El logo del comprobante no se modifica.

La activación es **manual**, no se programa por fechas. El tema permanece hasta cambiarlo o elegir Sin decoración. Solo se muestra un tema a la vez para no sobrecargar la tienda.

### Verificación de 2.8

- **83 pruebas automatizadas** y compilación de producción correctas: stock compartido y separado, gramos, suma de presentaciones, cambios de cantidad, anulaciones/restauraciones, faltantes, ventas simultáneas, rechazo de stock manipulado, fallos antes/después de guardar y recuperación sin duplicación.
- Galerías, herencia de fotos y precio, límites de fotos, temas festivos válidos, mantenimiento del catálogo anterior y orden de ventas probados en código y API.
- Componentes reales revisados en Chrome con datos ficticios, dentro de una vista móvil de 390 px (375 px de contenido por la barra de desplazamiento): cambio de variante y foto, miniaturas, bloqueo por stock insuficiente, portada de variante, control de existencias, desactivar animación festiva y orden de ventas.
- Se comprobó que las fotos quedan dentro de su área y que los controles revisados no desbordan horizontalmente. Se revisó el gorrito sobre el logo. No se usaron contraseñas de producción ni se modificaron datos del negocio.
- No se desplegó sobre el dominio real. No se certificaron Safari/iOS ni teléfonos físicos. La apertura final de WhatsApp mantiene la limitación de prueba de 2.6. Lint conserva las incidencias anteriores descritas al final.

## Funciones conservadas de 2.7

En **Mi pedido**, encima de los productos, se agregó **Vaciar carrito**. Solo aparece cuando hay artículos. Al tocarlo muestra **¿Vaciar el carrito?** con dos opciones:

- **Cancelar:** mantiene todos los productos y vuelve al botón.
- **Sí, vaciar carrito:** quita todos los productos y presentaciones de una vez.

Se mantienen los botones **Quitar** de cada renglón para eliminar un producto individualmente. Al confirmar el vaciado se actualizan el contador, los totales y el carrito guardado en este navegador; permanece vacío después de recargar. El panel muestra **Explorar productos** para empezar de nuevo.

El vaciado afecta los productos del carrito del visitante. No modifica catálogo, fotos, registros administrativos ni pedidos que ya hayan sido enviados por WhatsApp. El nombre, las notas y la modalidad de entrega de esta sesión se conservan. No hay un botón de deshacer después de confirmar; por eso se pregunta antes de quitar todo. Durante la revisión de precios para abrir WhatsApp se deshabilita Vaciar carrito.

La confirmación usa controles de al menos 44 px y se adapta al ancho del celular. Al abrirla el foco va a **Cancelar**; al cancelar vuelve a **Vaciar carrito**. Al confirmar queda en el botón para cerrar el panel.

### Verificación de 2.7

- **67 pruebas automatizadas y compilación de producción correctas**; no se alteró la API ni el cálculo de pedidos.
- En Chrome, vista móvil de 390 px con productos ficticios: se verificó abrir la confirmación, cancelar sin perder los dos artículos, quitar uno individualmente, vaciar el restante y recargar conservando el contador en cero.
- Se verificó que la confirmación no desborde horizontalmente y que el foco pase a Cancelar y vuelva al control al cancelar. El botón Vaciar carrito desaparece cuando ya no quedan artículos.

Este ZIP incluye todos los cambios anteriores. No necesita variables nuevas ni reimportar datos. Subí el código completo al mismo repositorio/proyecto Netlify y desplegá. No se desplegó al dominio real durante esta revisión.

## Funciones conservadas de 2.6

El último paso del carrito ahora tiene un solo botón: **Continuar en WhatsApp**. Al tocarlo, se validan precios, cantidades, variantes y disponibilidad con el servidor. Si todo está correcto, abre WhatsApp con el mensaje completo; ya no hay que preparar el pedido y después tocar otro botón para abrirlo.

El cliente sigue teniendo que **tocar Enviar dentro de WhatsApp**. La web no envía mensajes por su cuenta ni registra una venta al abrir el chat. La disponibilidad y entrega se confirman cuando el local responde.

La apertura usa la misma pestaña para evitar el bloqueo de ventanas emergentes tras esperar la respuesta del servidor. El dispositivo decide si abrir la aplicación o WhatsApp Web. El carrito conserva sus productos para volver a la web; abrir WhatsApp no lo vacía ni marca el pedido como enviado.

Si cambian los precios, un producto deja de estar disponible o falla la conexión, el carrito muestra el error sin abrir WhatsApp. Las revisiones sin respuesta se cancelan a los 15 segundos y permiten reintentar. Durante la revisión se evitan solicitudes duplicadas. Cambiar productos, nombre, notas o entrega, o cerrar el carrito, cancela una apertura pendiente para no continuar con datos anteriores.

### Verificación de 2.6

- Las **67 pruebas automatizadas** y la compilación de producción pasan. Se conservan las validaciones de precios obsoletos y cálculos del servidor.
- Se revisó el botón único en escritorio y en una vista móvil de 390 px con datos ficticios, sin desborde horizontal. El botón móvil mantiene 48 px de alto.
- Al probar la apertura externa, la política del navegador de pruebas rechazó el protocolo de la aplicación de WhatsApp. Por esa limitación no se certifica el chat final, el salto a una app instalada ni el comportamiento en teléfonos físicos. No se envió ningún mensaje.

Esta entrega incluye todos los cambios de 2.5 y anteriores. No necesita variables nuevas ni reimportar productos o registros. Reemplazá el código completo en el repositorio conectado al mismo proyecto Netlify y desplegá. No se ha desplegado sobre el dominio real.

## Funciones conservadas de 2.5

### Fotos sin superponerse al producto

Se corrigió el desborde que hacía que algunas fotos verticales taparan el nombre, el precio y los controles. La tarjeta mantiene la imagen completa dentro de su área, en móvil y escritorio, sin deformarla. Se aplica también a las fotos que ya subiste; no hace falta cargarlas otra vez. Los márgenes blancos que estén dentro del archivo se conservan.

Se mantienen los límites de carga: JPG/PNG/WebP de hasta 12 MB en el navegador; imagen guardada de hasta 1200 px por lado y 600 KB, más miniatura de hasta 480 px, validadas en el servidor.

### Agregar, editar y desactivar medios de pago

1. Entrá a **Ventas y gastos → Comisiones y presupuesto** y elegí el año correspondiente arriba.
2. Modificá los medios existentes o tocá **Agregar medio de pago** y escribí un nombre único.
3. Usá **Agregar descuento o impuesto** para configurar sus conceptos y porcentajes. Sin descuentos equivale a 0%. Un porcentaje vacío queda pendiente y no se puede utilizar para una venta nueva.
4. Si hay varios descuentos, elegí aplicarlos uno después del otro sobre el neto restante o todos sobre el total bruto. La vista previa muestra el resultado de cobrar $10.000.
5. Tocá **Guardar medios y comisiones**. Los medios activos aparecen al registrar ventas y al asignar todo el total a un medio.

| Medio inicial | Descuentos |
| --- | --- |
| Efectivo | 0% |
| Transferencia | 0% |
| QR DNI | 0,06% |
| Débito | 0,06% |
| QR Posnet | 0,97% |
| Crédito (Payway) | 7,62% de Payway y después 0,06% de impuestos sobre el neto |

Los porcentajes son los indicados por el propietario para este proyecto. **0,06% equivale a $6 cada $10.000; 0,6% equivale a $60.** Se corrigieron los valores iniciales de los medios nuevos. El crédito confirmado usa cálculo secuencial: $10.000 − 7,62% = $9.238; después se descuenta 0,06% de ese neto. Resultado final redondeado al centavo: **comisión $767,54 y neto $9.232,46**.

La configuración es por año: los años nuevos utilizan esos valores iniciales. Revisalos si cambian los acuerdos de cobro. El vaciado general sigue tomando como plantilla las comisiones del año desde el que se confirma. Se admiten hasta 24 medios y cinco conceptos por medio.

### Conservar el historial

Las ventas nuevas guardan una copia del nombre del medio, los conceptos, las tasas, la forma de cálculo y la comisión. Renombrar, desactivar o cambiar porcentajes no altera ventas anteriores. Por eso se ofrece desactivar en lugar de eliminar. Un medio inactivo no aparece para ventas nuevas, pero sigue visible al consultar o editar su historial.

Al editar una venta, un cobro con el mismo medio y bruto conserva su comisión original. Si cambiás el importe de ese cobro, se recalcula con la configuración vigente y el medio tiene que estar activo. Podés reactivarlo o elegir otro medio. Agregar o quitar otros cobros no cambia los que quedaron iguales.

La primera carga actualiza la configuración antigua al perfil de medios indicado arriba, conservando el saldo inicial y los movimientos. Esa configuración se guarda al hacer la primera operación en el año. **No se recalculan las comisiones de ventas ya registradas.** El antiguo QR genérico queda como **QR (histórico)**, inactivo: no se puede inferir si las ventas anteriores fueron por DNI o Posnet. El medio combinado de efectivo y transferencia del Excel también queda histórico e inactivo.

El importador conserva los descuentos del Excel en sus operaciones históricas. Ya no ofrece reemplazar los medios vigentes con esas tasas. Los respaldos JSON conservan los medios personalizados y los cobros históricos; restaurar un respaldo reemplaza la gestión de ese año como antes. El comprobante del cliente usa el nombre guardado y el importe bruto; las comisiones internas no aparecen.

### Verificación de 2.5

- **67 pruebas automatizadas** y compilación de producción correctas, incluyendo cálculo secuencial, porcentajes con dos decimales, cobros combinados, cambios de configuración, historial, respaldos, Excel y API privada.
- Se reprodujo el fallo anterior con una imagen vertical: excedía el área de foto y se superponía al cuerpo de la tarjeta. Se comprobó la corrección con imágenes verticales, horizontales y cuadradas en móvil (375 px útiles dentro de una vista de 390 px) y escritorio.
- Se revisaron los componentes reales con datos ficticios: alta de un medio con 1,25%, guardado local, aparición en el formulario de venta y resultado de $12,50 de comisión sobre $1.000. No hubo desborde horizontal en esos controles.
- La persistencia y el cálculo del servidor, incluido el rechazo de comisiones manipuladas, se comprobaron con pruebas de API. Las revisiones visuales no usaron credenciales ni registros de producción.
- No se desplegó al dominio real ni se modificaron datos del negocio. No se certificaron teléfonos físicos ni Safari/iOS. El chequeo de lint conserva las limitaciones anteriores detalladas al final.

Esta entrega conserva las funciones de 2.4 y anteriores. **No requiere nuevas variables**, cambios de contraseña ni volver a importar datos. Reemplazá el código completo en el mismo repositorio/proyecto Netlify y desplegá.

## Funciones conservadas de 2.4

### Administrar categorías

Entrá a **Categorías** para crear, renombrar o quitar categorías. Renombrar actualiza las etiquetas de los productos actuales. Quitar una categoría conserva los productos y sus otras etiquetas; si alguno queda sin ninguna, pasa a **Sin categoría**. Esa categoría de respaldo no se puede quitar mientras sea la única de algún producto.

En **Editar producto → Categorías del producto** podés seleccionar varias etiquetas (hasta 12). También podés crear una desde ese editor. El producto aparece una sola vez en los resultados y se encuentra desde cualquiera de sus categorías. La primera etiqueta seleccionada se usa como principal para compatibilidad con datos anteriores.

Las categorías ya existentes se reconocen automáticamente. Las nuevas categorías sin productos también se guardan. Todos los cambios quedan en el borrador hasta **Guardar cambios**.

### Presentaciones, sabores y precios por variante

En **Editar producto → Presentaciones y sabores → Agregar variante** configurá:

- Nombre: por ejemplo **Media docena**, **Docena**, **Maple**, **Queso 100 g** o **Picante 200 g**.
- **Usar el mismo importe que el precio base**, o desmarcarlo y escribir un precio propio.
- Venta por **Unidad / paquete** o **Por peso**, con base de gramos, mínimo e incremento propios.
- Disponibilidad de cada variante.

Para un paquete de snack de 100 g, usá Unidad / paquete y poné el gramaje en el nombre. Para venta a granel, usá Por peso y especificá a cuántos gramos corresponde el precio. Una docena o un maple se venden como una unidad de esa presentación; el sistema no los convierte a huevos individuales.

Si el producto tiene variantes, el cliente elige entre las opciones disponibles de una sola tarjeta. Puede agregar varias presentaciones al mismo pedido y cada una conserva cantidad, precio y subtotal propios. El nombre de la variante aparece en WhatsApp, ventas, ranking y comprobante. Las variantes que heredan el importe base toman ese importe para su propia presentación o base de gramos.

No se agrupan automáticamente los artículos que ya estaban separados. Para reunir los huevos, elegí un artículo principal, agregá sus variantes con los precios revisados y ocultá los artículos anteriores que ya no quieras mostrar. Las ventas anteriores no se fusionan ni se borran. Para faltas de stock temporales, ocultá la variante en lugar de quitarla.

Si un cliente tenía guardado en su carrito un artículo que luego convertís a variantes, tendrá que quitar ese renglón y volver a elegir una presentación. El sitio no adivina cuál quería.

Límites: 30 variantes por producto, 120 categorías en el catálogo y hasta 80 renglones de producto/presentación por pedido o venta. Una variante por peso permite ajustar gramos según su mínimo e incremento.

### Cambiar precios manualmente o por porcentaje

- **Manual:** editá el precio base del producto o el precio propio de una variante.
- **Por producto:** en la fila de Productos, tocá el botón **%**.
- **Por filtro:** buscá o elegí una categoría y tocá **Ajustar precios del filtro**. Solo incluye los productos que coinciden con ese filtro, una vez cada uno.

El diálogo permite **Porcentaje** (por ejemplo, `10` sube 10%; `-5` baja 5%) o **Establecer un importe fijo**. Muestra cada valor anterior y nuevo antes de aplicar. Se redondea al centavo y se rechazan resultados de cero o fuera del rango admitido.

El ajuste incluye el precio base y **todas las variantes de los productos elegidos, incluso las ocultas**. Un precio propio aumenta por el mismo porcentaje; las variantes que comparten importe siguen el nuevo precio base. Importe fijo coloca el mismo valor en todos los precios incluidos. Para modificar una única presentación, usá su precio manual en Editar producto.

Tocá **Aplicar al borrador** y después **Guardar cambios** en el panel. Las ventas históricas conservan sus importes y no se recalculan. Si cambian los precios mientras un cliente arma el pedido, debe actualizar y revisar el carrito antes de preparar WhatsApp.

### PDF con logo transparente

El comprobante usa un PNG con canal alfa real, sin rectángulo beige. El formato sigue siendo **NO VÁLIDO COMO FACTURA**; no hay cambios en ARCA. La transparencia se conserva tanto en el PDF descargado como en la vista para imprimir.

### Compatibilidad y actualización

Conservá el mismo proyecto Netlify y las mismas dos variables. No hace falta reimportar productos ni planillas. Los catálogos antiguos se leen con su categoría original y sin variantes; al guardar se conserva la estructura ampliada. Los respaldos nuevos incluyen categorías y variantes. Una versión anterior de la app no conoce esos campos: una vez que los uses, no guardes el catálogo desde una versión anterior.

El importador de PDF plano conserva las categorías adicionales de productos existentes. **Omite cambios de precio en productos que ya tienen variantes**, porque una fila sin presentación no permite saber qué variante actualizar. El aviso muestra cuántos requieren revisión manual; usá el editor o el ajuste porcentual.

Las categorías históricas de las ventas y sus nombres/precios se conservan como fueron registrados. El ranking separa variantes; no convierte cantidades de docenas, maples y paquetes a una unidad común.

### Verificación de la entrega anterior (2.4)

- **58 pruebas automatizadas** y compilación de producción correctas.
- Pedido con dos variantes del mismo producto revisado en Chrome, dentro de una vista de 390 px: nombres, cantidades, total y texto de WhatsApp correctos. No se envió el mensaje a nadie.
- Componentes del panel revisados de forma aislada con datos ficticios a 390 px: cambio de categoría, selección múltiple, nueva variante con precio propio, aumento del 10%, registro detallado y comprobante. No hubo desborde horizontal en los controles revisados.
- Persistencia, acceso privado y validación de precios/categorías/variantes comprobados mediante pruebas de API. No se usaron credenciales de producción para las revisiones visuales.
- PDF renderizado y revisado con variantes y logo transparente. Se verificó la máscara alfa embebida y los totales.
- No se certificaron teléfonos físicos, Safari/iOS ni el selector nativo de compartir. No se desplegó sobre el dominio real ni se alteraron datos de producción.

## Funciones conservadas de 2.3

### Productos organizados en el panel

En **Productos**, combiná el buscador con **Categoría**. La lista se ordena por categoría y nombre y muestra cuántos productos coinciden. **Todas las categorías** repone el catálogo completo. Este filtro también funciona en la presentación de tarjetas del teléfono.

### Horarios editables

En **Tienda y entregas → Horarios / aviso del local** podés modificar el texto y guardar el catálogo. El horario habitual configurado es:

- Lunes a viernes: **10:00 a 13:30 y 16:00 a 19:00**.
- Sábados: **10:00 a 14:00**.
- Domingos: **cerrado**.

El aviso genérico de las versiones anteriores se reemplaza automáticamente por ese horario. Si ya habías guardado un horario personalizado, se conserva: tocá **Usar el horario habitual de Dietética Sur** para poner el nuevo texto y guardá. Podés volver a editarlo cuando quieras. La tienda muestra los saltos de línea.

### Animaciones de la tienda

Se incorporan apariciones suaves al recorrer la página, pequeños efectos en productos y botones y entrada del carrito. Se aplican también a productos que aparezcan al filtrar o cargar más. Se respetan las preferencias del dispositivo de reducir movimiento. El contenido sigue visible si JavaScript o el observador de animaciones no están disponibles.

### Registrar qué producto se vende

1. En **Ventas y gastos → Registrar venta**, elegí **Una venta individual** y **Con productos**.
2. Buscá por nombre o categoría y tocá **Agregar**. Cargá gramos reales o unidades enteras en cada renglón; podés incluir hasta 80 productos.
3. El precio se toma del **catálogo guardado**, aunque haya cambios sin guardar en otra pestaña del panel. Si cambiaron los precios desde otro dispositivo, actualizá antes de guardar.
4. Al agregar productos se completa efectivo si todavía no habías repartido los cobros. También podés asignar todo el total a un medio de pago o repartirlo entre varios. El bruto de los cobros tiene que coincidir exactamente con el total de productos. Las comisiones se calculan aparte.
5. Podés escribir el nombre del cliente para el comprobante. Tocá **Guardar movimiento** o **Guardar y ver comprobante**.

Cada venta conserva una copia de nombre, categoría, precio, base y cantidad. Cambiar o eliminar el producto del catálogo no modifica las ventas históricas. Si editás una venta, sus productos existentes mantienen el precio original; los nuevos productos agregados usan el catálogo vigente.

**Solo importe** permite seguir registrando ventas antiguas o totales sin artículos. **El total diario no se mezcla con ventas individuales de esa misma fecha**, para evitar contarlas dos veces. La modalidad Con productos usa ventas individuales.

### Ranking de productos vendidos

Abrí **Ventas y gastos → Productos vendidos** y seleccioná día, mes o año con los filtros superiores. Muestra cantidad vendida, importe bruto y en cuántas ventas aparece cada producto. Podés filtrar por categoría y ordenar por frecuencia o importe. Los gramos y las unidades se mantienen separados.

El ranking excluye movimientos anulados y meses que usan un resumen histórico mensual. Muestra cuántas ventas tienen detalle y cuántos registros carecen de productos. **No se pueden reconstruir artículos a partir de un total del Excel**: el ranking empieza a ser útil cuando se cargan productos en las ventas nuevas. El importe del ranking es bruto vendido, no ganancia ni margen.

El respaldo JSON conserva el detalle y el cliente. El CSV del año agrega esas dos columnas al final. Los datos anteriores siguen siendo compatibles y no hace falta volver a importarlos.

### Comprobante con logo para el cliente

Desde **Guardar y ver comprobante**, o desde **Movimientos → Comprobante** de una venta individual activa, podés:

- **Descargar PDF**: genera un archivo PDF real con logo, referencia, fecha, cliente opcional, productos, cantidades, precios, total bruto y medios de pago.
- **Compartir PDF**: abre el selector del dispositivo cuando el navegador permite compartir archivos. Elegí WhatsApp y el contacto del cliente. Si no está disponible, se descarga el PDF para adjuntarlo manualmente. La web no lo envía por su cuenta.
- **Imprimir**: abre la impresión del navegador con una vista A4 que muestra solo el comprobante.

El comprobante se genera en el dispositivo, sin subirlo a otro proveedor. No incluye comisiones, netos internos ni notas privadas. No registra otra venta. Para ventas individuales antiguas sin productos ofrece un comprobante genérico, identificado como venta sin detalle. No se ofrece para totales diarios ni ventas anuladas.

**Es un comprobante no fiscal, identificado con «NO VÁLIDO COMO FACTURA».** No tiene CAE, numeración fiscal ni integración ARCA. La referencia identifica la venta; al corregirla e imprimir de nuevo, el documento refleja los datos actuales. No se guarda un archivo fiscal emitido o inmutable.

## Uber Envíos

- La franja de servicios incluye **Coordinamos por Uber Envíos** cuando esa modalidad está habilitada.
- El carrito ofrece **Envío por Uber Envíos** con el texto **A tu cargo. Coordinamos por WhatsApp antes de enviarlo.**
- El resumen que prepara el cliente para WhatsApp mantiene esa aclaración y avisa que el envío no está incluido en el total. La web no solicita el envío automáticamente.

## Ver ingresos y gastos por día

En **Ventas y gastos**, elegí el año y cambiá **Vista → Día**. Seleccioná la fecha: el resumen muestra ingresos netos, comisiones, gastos y diferencia del día. En **Movimientos** se aplica la misma fecha. Al registrar una venta, gasto u otro ingreso desde esa vista, el formulario propone el día seleccionado.

Los gastos de la planilla de presupuesto que solo tienen mes no tienen un día conocido: siguen en el resumen mensual y aparecen como aviso en la vista diaria. No se asignan al día 1. Los resúmenes históricos mensuales de ventas tampoco se reparten artificialmente entre días. Para un detalle diario completo, cada movimiento debe tener su fecha real.

## Qué es el saldo inicial

Es el dinero que había disponible **antes del primer movimiento incluido en el año que estás registrando**. No es una venta ni otro ingreso. Si empezás a registrar a mitad de año sin cargar los meses anteriores, usá el disponible justo antes de empezar ese registro. Si cargás todo el año, usá el disponible al comienzo del año. Dejalo en $0 si no querés arrastrar dinero anterior.

Ejemplo: saldo inicial de $50.000 + ingresos netos registrados de $30.000 − gastos de $10.000 = saldo acumulado de $70.000. El saldo inicial afecta el acumulado, no los ingresos ni la diferencia de cada día o mes.

Se configura en **Ventas y gastos → Comisiones y presupuesto → Saldo inicial del año**. La explicación también está junto al campo.

## Vaciar registros con confirmación

Entrá en **Ventas y gastos → Comisiones y presupuesto → Vaciar registros…** y elegí:

- **Solo el año seleccionado:** escribí, por ejemplo, `BORRAR 2026`.
- **Todos los años de gestión:** escribí `BORRAR TODA LA GESTION`.

Luego tocá **Confirmar vaciado**. El botón permanece deshabilitado hasta que la frase coincida y el servidor también la verifica. Podés cancelar antes de confirmar.

Se vacían ventas, otros ingresos, gastos, resúmenes importados, presupuestos e historial, incluidos los movimientos anulados. El saldo inicial vuelve a $0. Se conservan catálogo, fotos y comisiones. El vaciado de un año conserva los demás años. El vaciado general usa como configuración inicial las comisiones del año desde el que lo confirmaste.

El diálogo permite descargar un respaldo JSON del año seleccionado. Ese respaldo **no incluye todos los años**: si querés conservar otros, descargalos desde **Movimientos** antes de vaciar. La restauración se hace desde **Importar Excel → Restaurar un respaldo JSON del año**.

### Detalle para mantenimiento

El vaciado general cambia de forma atómica el registro activo de gestión, para evitar un vaciado parcial de varios años. Las generaciones anteriores permanecen en el almacenamiento privado como recuperación interna, sin acceso desde el panel ni inclusión en los totales. **No es un borrado físico definitivo de Netlify Blobs** ni tiene un botón de deshacer en la interfaz. El vaciado individual reemplaza el documento activo de ese año. Para recuperar desde el panel, usá un respaldo exportado previamente.

Las pestañas que estaban abiertas antes de un vaciado general deben actualizar datos antes de guardar. El control de versiones también impide sobrescribir movimientos del mismo año desde otro dispositivo.

## Si todavía no migraste las planillas

1. En **Importar Excel**, elegí el año **2026**.
2. Importá primero el registro diario de ventas, revisá las filas y confirmá. Las operaciones históricas conservan las comisiones del archivo sin reemplazar los medios actuales. Dejá activado preferir el registro diario en meses coincidentes.
3. Importá después el presupuesto mensual/anual. En la plantilla recibida, los ingresos semanales representan netos recibidos. Los gastos se importan con precisión mensual porque la planilla no contiene el día de cada pago.
4. Revisá la diferencia señalada para noviembre. Se cuenta el registro diario una sola vez y se conserva el resumen semanal como referencia. Los meses sin diario pueden conservar sus resúmenes mensuales.
5. Compará los importes con comprobantes/cierres reales antes de reemplazar tu operación habitual. A partir de ahí cargá ventas confirmadas y gastos desde el panel. No mezcles ventas individuales y un total diario de las mismas ventas.

No subas las planillas al repositorio público. Reimportar una fila ya conocida no la modifica ni restaura anulaciones; corregí el movimiento desde **Editar**.

## Verificación anterior y alcance general

- La versión 2.3 tenía 45 pruebas; en 2.4 se ampliaron a las 58 indicadas arriba. Incluyen ventas por productos, precios históricos, restauración, ranking, filtros, horarios y PDF de varias páginas.
- Los PDF de prueba se renderizaron y revisaron visualmente; se verificaron importes, caracteres y márgenes en documentos de 1 y 11 páginas.
- En aquella entrega, la revisión de 2.3 en navegador quedó limitada por una restricción de acceso del entorno de pruebas. No se verificó el selector nativo para compartir ni la impresión en un teléfono físico. No se hizo un deploy al dominio ni se borraron datos reales.
- Se conservan las adaptaciones móviles y la optimización de fotos de 2.1: máximo 1200 px por lado y 600 KB en WebP, con miniaturas de hasta 480 px y validación del servidor.
- Las revisiones de versiones anteriores incluyeron vistas de 360, 390 y 768 px y escritorio; no son una certificación visual de los controles nuevos de 2.3. No se certificaron teléfonos físicos ni Safari/iOS; no se promete compatibilidad universal del 100%.

El chequeo adicional `npm run lint` todavía falla por incidencias ya presentes en 2.1: reglas sobre enlaces y efectos de React, una variable local llamada `module` y el archivo minificado de PDF.js. No se presenta como un chequeo aprobado.

La diferencia de ingresos y gastos no equivale a ganancia sobre el stock vendido. QR y tarjetas muestran netos calculados, sin verificar acreditaciones bancarias. Los pedidos que abren WhatsApp no registran ventas automáticamente. ARCA sigue pendiente para una etapa futura.

El registro admite hasta 10.000 movimientos por año y 1.500 por archivo de importación. Los datos se guardan en el mismo proyecto Netlify, separados del catálogo público. Conservá ese proyecto al desplegar actualizaciones.
