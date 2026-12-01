# Actualización 2.2: Uber Envíos, vista diaria y vaciado de gestión

## Actualizar la web actual

1. Extraé el ZIP y reemplazá en GitHub el proyecto con **todo el contenido de la carpeta `dietetica-sur`**. `package.json` y `netlify.toml` deben quedar en la raíz del repositorio. No subas el ZIP como un archivo.
2. Conservá las variables `ADMIN_PASSWORD` y `ADMIN_SESSION_SECRET` que ya configuraste en Netlify, con ámbito **Functions**. Esta actualización no necesita variables nuevas.
3. Ejecutá un deploy completo desde GitHub/Netlify. Además del sitio se deben publicar las funciones; no alcanza con subir solamente `out`.
4. Entrá a `/admin/` con la misma contraseña y abrí **Ventas y gastos**.

Al actualizar el mismo proyecto Netlify se conservan los productos, fotos y registros privados. **El deploy no vacía la gestión.** Si ya importaste las planillas en 2.1, no hace falta volver a importarlas. Los originales XLSX y los importes del negocio no están incluidos en este ZIP.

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

- 35 pruebas automatizadas y compilación de producción correctas.
- Filtro diario y confirmación de vaciado revisados en Chrome con un área móvil de 390 px y datos ficticios. La página no presentó desborde horizontal. No se ejecutó un vaciado de datos reales ni se hizo un deploy al dominio.
- Se conservan las adaptaciones móviles y la optimización de fotos de 2.1: máximo 1200 px por lado y 600 KB en WebP, con miniaturas de hasta 480 px y validación del servidor.
- Las revisiones anteriores incluyeron vistas de 360, 390 y 768 px y escritorio. No se certificaron teléfonos físicos ni Safari/iOS; no se promete compatibilidad universal del 100%.

El chequeo adicional `npm run lint` todavía falla por incidencias ya presentes en 2.1: reglas sobre enlaces y efectos de React, una variable local llamada `module` y el archivo minificado de PDF.js. No se presenta como un chequeo aprobado.

La diferencia de ingresos y gastos no equivale a ganancia sobre el stock vendido. QR y tarjetas muestran netos calculados, sin verificar acreditaciones bancarias. Los pedidos que abren WhatsApp no registran ventas automáticamente. ARCA sigue pendiente para una etapa futura.

El registro admite hasta 10.000 movimientos por año y 1.500 por archivo de importación. Los datos se guardan en el mismo proyecto Netlify, separados del catálogo público. Conservá ese proyecto al desplegar actualizaciones.
