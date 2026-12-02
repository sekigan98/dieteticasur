# Actualización 2.7: vaciar carrito con confirmación

## Actualizar la web actual

1. Extraé el ZIP y reemplazá en GitHub el proyecto con **todo el contenido de la carpeta `dietetica-sur`**. `package.json` y `netlify.toml` deben quedar en la raíz del repositorio. No subas el ZIP como un archivo.
2. Conservá las variables `ADMIN_PASSWORD` y `ADMIN_SESSION_SECRET` que ya configuraste en Netlify, con ámbito **Functions**. Esta actualización no necesita variables nuevas.
3. Ejecutá un deploy completo desde GitHub/Netlify. Además del sitio se deben publicar las funciones; no alcanza con subir solamente `out`.
4. Entrá a `/admin/` con la misma contraseña y abrí **Ventas y gastos**.

Al actualizar el mismo proyecto Netlify se conservan los productos, fotos y registros privados. **El deploy no vacía la gestión.** Si ya importaste las planillas en 2.1, no hace falta volver a importarlas. Los originales XLSX y los importes del negocio no están incluidos en este ZIP.

## Novedades de 2.7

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
