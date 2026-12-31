# Dietética Sur 2.24.1 · Cuánto voy facturando

Actualización incremental para aplicar sobre la versión 2.24.0 entregada anteriormente. El ZIP contiene solamente los archivos nuevos y modificados de esta mejora. No hay archivos para eliminar ni variables nuevas.

## Instalar

Descomprimí sobre la raíz del proyecto conservando las carpetas, reemplazá los archivos incluidos y subilos a GitHub para que Netlify publique la actualización. Después recargá el panel en los dispositivos donde lo uses.

## Usar el resumen

Entrá en **Facturación ARCA → Cuánto voy facturando**. Al abrirlo muestra el mes actual y permite elegir:

- **Semana:** de lunes a domingo, seleccionando cualquier día de la semana.
- **Mes:** mes calendario completo.
- **Año:** año calendario completo.
- **Entre fechas:** rango personalizado con Desde y Hasta incluidos.

Muestra el total en pesos y la cantidad de facturas confirmadas. Las semanas y los rangos que cruzan de mes o año consultan todos los períodos necesarios. “Actualizar total” vuelve a leer los registros guardados.

## Qué se suma

Facturas C confirmadas de **Producción**, según su **fecha de emisión** y por el importe final autorizado. No suma ventas sin facturar, intentos pendientes, rechazos ni facturas de prueba. El ambiente seleccionado para emitir o los filtros del historial no modifican la definición de este total.

Se cuentan únicamente los comprobantes emitidos y registrados por esta web. Las facturas emitidas desde Comprobantes en Línea u otro sistema no se importan automáticamente. El resumen no intenta emitir facturas ni solicita una nueva autorización a ARCA.

Las entradas repetidas del mismo comprobante se cuentan una sola vez. También se recupera para el total una autorización ya guardada que todavía esté completando su índice. Si existen datos inconsistentes, se muestra un error en lugar de un total menor o un cero engañoso.

El historial, la descarga de PDF y los controles de configuración siguen disponibles en las otras secciones de Facturación ARCA.

## Verificación

Pruebas para semanas que cruzan de año, meses bisiestos, extremos inclusivos, fechas inválidas, sumas en centavos, exclusión de pruebas y rechazos, duplicados, autorizaciones en recuperación y acceso privado. Compilación de producción y controles en navegador con pantallas de celular y computadora. No se emitieron facturas reales para verificar esta entrega.

Resultado: 374 pruebas automáticas aprobadas, compilación de producción correcta y 13 verificaciones de navegador sin errores de ejecución. ESLint conserva las 102 advertencias previas, sin errores nuevos.
