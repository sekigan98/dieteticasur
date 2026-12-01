# Actualización 2.1: celular, fotos y gestión del local

1. Reemplazá en GitHub el contenido del proyecto con **todo el contenido de esta carpeta**. `package.json` y `netlify.toml` quedan en la raíz. No subas el ZIP como archivo al repositorio.
2. Conservá las variables `ADMIN_PASSWORD` y `ADMIN_SESSION_SECRET` que ya configuraste en Netlify. Esta actualización no necesita otras claves.
3. Ejecutá un deploy completo desde GitHub/Netlify. Además del sitio se deben publicar las funciones. No alcanza con subir solamente `out`.
4. Entrá a `/admin/` con la misma contraseña.
5. Abrí **Ventas y gastos → Importar Excel**. Elegí el año **2026**.
6. Importá primero el registro diario de ventas, revisá las filas y confirmá. Dejá activado usar las comisiones del archivo y preferir el registro diario en meses coincidentes.
7. Importá después el presupuesto mensual/anual. En tu archivo, los ingresos semanales representan netos recibidos. Revisá esa interpretación antes de confirmar. Los gastos se importan con precisión mensual porque la planilla no contiene el día de cada pago.
8. En **Resumen**, revisá la diferencia señalada para noviembre. La app usa el registro diario una sola vez; el resumen semanal queda como referencia para conciliar. Los meses anteriores sin diario conservan sus resúmenes mensuales.
9. A partir de ahí, cargá ventas confirmadas y gastos desde el panel. Registrá cada venta individual o un total diario, sin mezclarlos en el mismo día. Los pedidos que abren WhatsApp no se registran como venta.
10. Descargá un respaldo JSON periódicamente desde **Movimientos**. Antes de dejar de usar Excel, compará algunos días con los comprobantes/cierres reales y confirmá los importes que difieren.

Los originales XLSX y los importes del negocio **no están incluidos en este ZIP**: se importan desde tu dispositivo al registro privado después de ingresar al panel. No subas las planillas al repositorio de la web.

## Qué incorpora

- Ventas con efectivo, transferencia, QR, débito, crédito y pagos combinados.
- Comisiones configurables; crédito aplica los dos descuentos sucesivamente. Cada venta conserva sus comisiones si luego cambian los porcentajes.
- Gastos, otros ingresos, objetivos mensuales de gastos y saldo inicial del año.
- Resumen mensual/anual, elección de fuente para el histórico y aviso de diferencias con el presupuesto.
- Edición, anulación/restauración e historial de las últimas 10 modificaciones por movimiento.
- Exportación CSV y respaldo/restauración JSON por año. La restauración reemplaza el año, requiere confirmación y reinicia el historial de revisiones de ese respaldo.
- Escrituras con control de versión para no pisar cambios entre dispositivos.
- Fotos almacenadas en WebP: máximo 1200 px por lado y 600 KB. Miniaturas de hasta 480 px para las tarjetas. La optimización también se verifica en el servidor.
- Interfaz móvil: catálogo y formularios adaptados, botones táctiles, campos de 16 px para reducir el zoom involuntario en iPhone, productos como tarjetas en administración y resúmenes anchos con desplazamiento dentro de su contenedor.

## Límites que conviene conocer

El saldo de movimientos no es la ganancia sobre los productos vendidos: las compras de mercadería, retiros y gastos no equivalen al costo del stock efectivamente vendido. QR y tarjetas muestran netos calculados; la app no verifica acreditaciones bancarias ni integra ARCA todavía.

Las pruebas de navegador se hicieron en Chrome, con vistas de 360, 390 y 768 px, además de escritorio. No se certificó en teléfonos físicos ni en Safari/iOS. No se promete compatibilidad universal del 100%.

Los importadores reconocen las dos plantillas recibidas; no son lectores contables universales. Omiten filas de totales para evitar duplicarlas. Reimportar una fila ya conocida no la modifica ni restaura anulaciones. Para corregir un movimiento ya importado, usá Editar en el panel.

El registro admite hasta 10.000 movimientos por año y 1.500 por archivo de importación. Los datos se guardan en el mismo proyecto Netlify, separados del catálogo público. Conservá ese proyecto al desplegar actualizaciones.
