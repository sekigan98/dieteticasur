# Dietética Sur 2.11.2

## Cambio de esta revisión

La elección fiscal se muestra en un cartel después de guardar la venta. Se elimina la selección obligatoria dentro del formulario. **Sí** solicita automáticamente a ARCA la Factura C como consumidor final sin otro formulario, salvo identificación obligatoria; **No** finaliza y conserva la venta. El panel no requiere volver a cargar la operación en el portal de ARCA una vez configurada la conexión.

## Aplicación

1. Reemplazá los archivos del ZIP SOLO_Modificados sobre el proyecto actual, respetando `dietetica-sur/`. Se parte de la entrega 2.10.0 más el cambio de sitemap ya entregado.
2. Se agregaron dependencias: se debe actualizar `package.json` y `package-lock.json`. Netlify instala automáticamente; para probar localmente ejecutá `npm ci` y `npm run dev`.
3. Conservá las variables de acceso al panel. No vacíes ni borres los almacenes de Netlify. El catálogo y la gestión existentes se leen sin una importación manual.
4. El catálogo público conserva su diseño. Las funciones nuevas están en el panel de administración.

## Funciones incluidas

- Campos privados de texto, número o fecha para productos y lotes.
- Varios lotes por producto/presentación, con cantidades, códigos, ingreso y vencimiento.
- Vencimientos ordenados, filtros, aviso configurable y notificaciones opcionales con panel abierto.
- Descuento por lote que vence primero, exclusión de vencidos y devolución al corregir/anular ventas comerciales.
- Al finalizar cada venta individual: cartel **¿Desea facturar esta venta?**, botones **Sí** y **No**. La elección se muestra después de guardar la venta, sin volver a registrar el cobro ni descontar stock.
- Módulo ARCA para emisor monotributista: autenticación, Factura C, numeración, CAE, consulta y recuperación de reintentos, PDF con QR.
- Registro fiscal separado y protección de las ventas facturadas contra cambios que invaliden su relación con el comprobante.

## Activación fiscal pendiente

Leé `ARCA_SETUP.md`. Se necesitan CUIT, datos del emisor, punto de venta Web Services y certificado/clave. La entrega usa homologación y emisión deshabilitada por defecto. Las pruebas automáticas usan respuestas controladas: falta homologar con las credenciales del comercio antes de emitir en producción. No se publicaron cambios en el sitio ni se emitieron facturas reales durante el desarrollo.

No incluye notas de crédito. La versión bloquea la edición/anulación de ventas facturadas; su corrección fiscal requiere el comprobante correspondiente.

## Comprobaciones

Las pruebas abarcan el catálogo y gestión existentes, consumo y devolución por lotes, stock compartido, aislamiento público/privado, fechas de Argentina, firma CMS, contrato SOAP de Factura C, reservas, doble clic, respuesta perdida, recuperación por consulta y generación de PDF de homologación. Los resultados definitivos de build y pruebas se informan con la entrega.

Verificación final: **121 pruebas automáticas aprobadas y compilación de producción aprobada**. La revisión visual interactiva quedó pendiente porque el navegador disponible no accedió al servidor local. El resultado no equivale a una homologación fiscal real.

Se actualizaron Next.js y su configuración de ESLint a 16.5.1 y dependencias compatibles. La auditoría mantiene avisos heredados en la cadena de importación Excel; no se aplicó la sustitución incompatible sugerida para ExcelJS. Esta entrega no constituye una auditoría integral de seguridad.
