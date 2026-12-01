# Actualización 2.3: categorías, productos vendidos y comprobantes PDF

## Actualizar la web actual

1. Extraé el ZIP y reemplazá en GitHub el proyecto con **todo el contenido de la carpeta `dietetica-sur`**. `package.json` y `netlify.toml` deben quedar en la raíz del repositorio. No subas el ZIP como un archivo.
2. Conservá las variables `ADMIN_PASSWORD` y `ADMIN_SESSION_SECRET` que ya configuraste en Netlify, con ámbito **Functions**. Esta actualización no necesita variables nuevas.
3. Ejecutá un deploy completo desde GitHub/Netlify. Además del sitio se deben publicar las funciones; no alcanza con subir solamente `out`.
4. Entrá a `/admin/` con la misma contraseña y abrí **Ventas y gastos**.

Al actualizar el mismo proyecto Netlify se conservan los productos, fotos y registros privados. **El deploy no vacía la gestión.** Si ya importaste las planillas en 2.1, no hace falta volver a importarlas. Los originales XLSX y los importes del negocio no están incluidos en este ZIP.

## Novedades de 2.3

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
2. Importá primero el registro diario de ventas, revisá las filas y confirmá. Dejá activado usar las comisiones del archivo y preferir el registro diario en meses coincidentes.
3. Importá después el presupuesto mensual/anual. En la plantilla recibida, los ingresos semanales representan netos recibidos. Los gastos se importan con precisión mensual porque la planilla no contiene el día de cada pago.
4. Revisá la diferencia señalada para noviembre. Se cuenta el registro diario una sola vez y se conserva el resumen semanal como referencia. Los meses sin diario pueden conservar sus resúmenes mensuales.
5. Compará los importes con comprobantes/cierres reales antes de reemplazar tu operación habitual. A partir de ahí cargá ventas confirmadas y gastos desde el panel. No mezcles ventas individuales y un total diario de las mismas ventas.

No subas las planillas al repositorio público. Reimportar una fila ya conocida no la modifica ni restaura anulaciones; corregí el movimiento desde **Editar**.

## Verificación y alcance

- 45 pruebas automatizadas y compilación de producción correctas. Incluyen ventas por productos, precios históricos, restauración, ranking, filtros, horarios y PDF de varias páginas.
- Los PDF de prueba se renderizaron y revisaron visualmente; se verificaron importes, caracteres y márgenes en documentos de 1 y 11 páginas.
- La revisión de 2.3 en navegador quedó limitada por una restricción de acceso del entorno de pruebas. No se verificó el selector nativo para compartir ni la impresión en un teléfono físico. No se hizo un deploy al dominio ni se borraron datos reales.
- Se conservan las adaptaciones móviles y la optimización de fotos de 2.1: máximo 1200 px por lado y 600 KB en WebP, con miniaturas de hasta 480 px y validación del servidor.
- Las revisiones de versiones anteriores incluyeron vistas de 360, 390 y 768 px y escritorio; no son una certificación visual de los controles nuevos de 2.3. No se certificaron teléfonos físicos ni Safari/iOS; no se promete compatibilidad universal del 100%.

El chequeo adicional `npm run lint` todavía falla por incidencias ya presentes en 2.1: reglas sobre enlaces y efectos de React, una variable local llamada `module` y el archivo minificado de PDF.js. No se presenta como un chequeo aprobado.

La diferencia de ingresos y gastos no equivale a ganancia sobre el stock vendido. QR y tarjetas muestran netos calculados, sin verificar acreditaciones bancarias. Los pedidos que abren WhatsApp no registran ventas automáticamente. ARCA sigue pendiente para una etapa futura.

El registro admite hasta 10.000 movimientos por año y 1.500 por archivo de importación. Los datos se guardan en el mismo proyecto Netlify, separados del catálogo público. Conservá ese proyecto al desplegar actualizaciones.
