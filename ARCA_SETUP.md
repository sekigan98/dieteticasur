# Dietética Sur 2.11.2 · Activación de Factura C

El código incluye conexión directa a WSAA/WSFEv1 de ARCA, para un emisor monotributista, Factura C (código 11), venta de bienes, pesos argentinos y autorización por CAE. El desarrollo se validó con respuestas controladas, firma CMS verificada con OpenSSL y pruebas de recuperación. **Todavía falta probarlo en homologación con las credenciales reales de Dietética Sur.** No se emitieron facturas ni se cambió el sitio publicado durante esta entrega.

## 1. Preparar acceso y punto de venta

Necesitás CUIT y razón social del emisor, domicilio fiscal/comercial que corresponde imprimir, condición o inscripción en Ingresos Brutos, fecha de inicio de actividades, punto de venta para Web Services, certificado digital y su clave privada.

El punto de venta debe corresponder al sistema Web Services. Verificá en ARCA los puntos existentes antes de crear otro; no asumas que el usado en Comprobantes en línea sirve para esta integración.

Homologación y producción tienen certificados y autorizaciones propios. En homologación se gestionan desde WSASS. En producción se usan Administración de Certificados Digitales y Administrador de Relaciones de Clave Fiscal; vinculá el certificado al servicio de facturación electrónica correspondiente.

No envíes claves fiscales, claves privadas ni archivos con secretos por chat. La clave fiscal se utiliza en el portal de ARCA; la aplicación no la pide ni la guarda.

Documentación oficial:

- https://www.arca.gob.ar/ws/documentacion/certificados.asp
- https://www.arca.gob.ar/ws/documentacion/wsaa.asp
- https://www.arca.gob.ar/ws/documentacion/ws-factura-electronica.asp
- https://www.arca.gob.ar/fe/emision-autorizacion/solicitud-autorizacion.asp

## 2. Si todavía no tenés clave y solicitud de certificado

Con Node.js y las dependencias del proyecto instaladas, ejecutá en una computadora propia:

```sh
npm ci
node scripts/arca-credentials.mjs csr --cuit TU_CUIT --name "TU RAZON SOCIAL"
```

Se crean `.arca-private/arca-private.key` y `.arca-private/arca-request.csr`. La carpeta está excluida de Git. Conservá la clave privada en un lugar seguro; el trámite recibe la solicitud CSR. El comando no reemplaza archivos existentes.

Después de obtener el certificado, guardalo en esa carpeta y prepará sus variables:

```sh
node scripts/arca-credentials.mjs env --cert .arca-private/arca-cert.crt --key .arca-private/arca-private.key
```

El comando verifica que la clave y el certificado coincidan y escribe `.arca-private/arca-secrets.env`. Copiá sus dos valores directamente a las variables privadas del servidor. No los subas al repositorio.

Si ya tenés un certificado y su clave, podés usar el segundo comando con sus rutas. El formato esperado es PEM y clave RSA sin contraseña; protegé su acceso en el servidor.

## 3. Configurar Netlify

En la configuración del mismo sitio, agregá las variables de `.env.example` con alcance **Functions**. Conservá `ADMIN_PASSWORD` y `ADMIN_SESSION_SECRET` actuales.

| Variable | Valor |
| --- | --- |
| `ARCA_ENVIRONMENT` | `homologation` para pruebas; `production` para emisión real |
| `ARCA_ENABLED` | `false` inicialmente; `true` habilita el botón de emisión |
| `ARCA_CUIT` | CUIT del emisor, sin guiones |
| `ARCA_POINT_OF_SALE` | Número habilitado para Web Services en ese ambiente |
| `ARCA_LEGAL_NAME` | Razón social del monotributista |
| `ARCA_ADDRESS` | Domicilio del emisor |
| `ARCA_IIBB` | Número/condición real de Ingresos Brutos |
| `ARCA_STARTED_ON` | Inicio de actividades, `AAAA-MM-DD` |
| `ARCA_CERT_BASE64` | Contenido del certificado PEM codificado en Base64 |
| `ARCA_KEY_BASE64` | Contenido de la clave privada PEM codificado en Base64 |

No uses prefijos `NEXT_PUBLIC_`. No cargues las credenciales en productos, textos de la tienda o JavaScript público. El registro fiscal usa un almacén privado separado de la gestión comercial. Su ticket de acceso también permanece en el servidor.

Hacé un nuevo despliegue después de cambiar las variables.

## 4. Verificar homologación

1. En el panel, abrí **Facturación ARCA**. Revisá el emisor y el cartel de homologación.
2. Usá **Probar conexión con ARCA**. Esto verifica autenticación y que el punto de venta aparezca habilitado; no emite comprobantes.
3. En el entorno de pruebas, registrá una venta individual de prueba. Al guardar, respondé **Sí** al cartel **¿Desea facturar esta venta?**.
4. **Sí** envía directamente la venta al servidor y solicita Factura C como consumidor final sin identificar cuando el importe lo permite. No muestra un segundo formulario ni otra confirmación en ese caso. Si el importe obliga a identificar al receptor, la emisión se detiene antes de reservar un número y permite completar DNI/CUIT. Para identificarlo por elección del cliente, usá **Ingresar CUIT/DNI del cliente antes de facturar** en el primer cartel.
5. Esperá la autorización y revisá CAE, número, fecha, total y PDF. El documento de homologación lleva la leyenda **SIN VALIDEZ FISCAL**.
6. Volvé a abrir la facturación de esa venta. Debe recuperar la misma factura, sin volver a cobrar ni emitir otro número.

Para no mezclar ventas comerciales con ensayos, realizá las pruebas en un deploy/contexto con datos y credenciales de homologación propios. No borres registros reales para preparar un ensayo.

## 5. Activar producción

Una vez validados los datos y la prueba de homologación, cargá certificado, clave y punto de venta de producción; configurá `ARCA_ENVIRONMENT=production`, verificá la conexión y habilitá `ARCA_ENABLED=true`. La primera emisión real debe corresponder a una venta real verificada. En producción se obtiene un CAE de ARCA; no se generan autorizaciones ficticias.

## Funcionamiento y límites de esta versión

- Después de guardar cada venta individual aparece **¿Desea facturar esta venta?**, con **Sí** y **No**. Sí solicita la emisión directamente a ARCA usando el total y detalle guardados; No finaliza conservando la venta registrada. Se usa consumidor final como opción automática y se piden datos únicamente si hacen falta para identificar al receptor. El registro y el descuento de stock ocurren una sola vez, antes de la pregunta. La facturación puede abrirse después desde Movimientos.
- El importe fiscal es el total bruto guardado en el servidor. Las comisiones no se descuentan del total de la factura.
- La factura se emite con la fecha actual de Argentina. Conserva una copia de los datos del emisor, receptor y detalle utilizados al autorizarla.
- El sistema reserva un número y consulta su estado antes de reintentar. Una caída de red mantiene la operación pendiente y bloquea cambios que puedan alterar esa venta. Reabrí **Facturación ARCA** desde esa misma venta para recuperar su resultado.
- Ante datos distintos en el número reservado, la operación queda bloqueada para revisión. No se descarta una reserva incierta ni se toma otro número automáticamente.
- Los errores de validación confirmados permiten corregir el receptor; si hubo un resultado incierto anterior, la reserva se conserva hasta resolverlo.
- Las ventas con factura autorizada quedan protegidas contra edición y anulación. **No incluye emisión de notas de crédito**, factura A/B, servicios, exportación, CAEA ni funcionamiento fiscal sin conexión. Una corrección fiscal se gestiona con el comprobante correspondiente fuera de esta versión.
- No uses simultáneamente otro sistema para emitir Facturas C en este mismo punto de venta mientras el sitio tiene una reserva pendiente. Si ocurre un conflicto, se conserva la reserva para revisión.
- El borrado/reemplazo de un año con ventas facturadas se bloquea. El registro de facturas no se elimina con el catálogo.
- El PDF incluye identificación de emisor/receptor, letra y código C/011, número, fecha, detalle, total, CAE, vencimiento del CAE y QR oficial. La exactitud de los datos cargados debe verificarse al configurar el emisor.

## Lotes, campos y avisos

En **Productos → Editar** se agregan campos privados de texto, número o fecha, tanto al producto como a cada lote. Para activar lotes se necesita control de stock; las cantidades se expresan en gramos o unidades de stock y su suma forma el stock total. Para huevos con presentaciones compartidas, se usan las mismas unidades individuales de stock del sistema existente.

Si activás lotes sobre mercadería existente, se crea un lote inicial sin fecha para distribuir y completar sus datos. No inventa vencimientos. Las variantes con stock separado tienen lotes separados.

En **Vencimientos** se muestran los lotes con existencias ordenados por fecha: vencidos, próximos y sin fecha. Se puede cambiar la anticipación entre 1 y 365 días; el valor inicial es 30. Guardá el catálogo para aplicar el cambio. Los lotes agotados no generan alertas.

Las ventas descuentan primero los lotes que vencen antes, dejando los que no tienen fecha para el final. Los vencidos se excluyen del stock disponible para nuevos pedidos y ventas. Las correcciones y anulaciones comerciales devuelven las cantidades al lote correspondiente; las devoluciones de ventas anteriores al control se registran como lote histórico sin fecha. Los lotes guardados se conservan para trazabilidad: dejalos en cero cuando se agoten o retires mercadería.

Los avisos están visibles dentro del panel. Las notificaciones del navegador requieren activación explícita, permiso y el panel abierto; no son alertas de fondo con la página cerrada y no envían WhatsApp ni correos. Usá **Actualizar** para traer ventas realizadas desde otro dispositivo.

## Emisión automática en 2.11.2

La pregunta Sí/No aparece después de guardar la venta. **Sí** constituye la confirmación para emitir; el clic envía una sola solicitud al servidor, muestra el progreso y devuelve la factura autorizada. No se emite al abrir una pantalla ni desde un efecto de React. El reintento consulta la misma reserva y no vuelve a registrar el cobro ni descontar existencias.

Para consumidor final sin identificación se usa DocTipo 99, DocNro 0 y condición de IVA 5. El PDF muestra **A CONSUMIDOR FINAL**, sin inventar un DNI. El monto se toma de la venta persistida. La regla se valida en el servidor en todas las modalidades de emisión.

Según la información oficial consultada el 07/12/2026, a partir de $10.000.000 inclusive se requiere identificar al consumidor final. Fuente: https://www.arca.gob.ar/fe/emision-autorizacion/datos-comprobantes.asp . Nombre y domicilio de consumidor final pueden completarse como NR. El valor puede ajustarse en `ARCA_CONSUMER_FINAL_LIMIT_PESOS` si cambia la normativa; no es una opción editable desde el navegador del cliente. Los receptores de otras condiciones de IVA siguen requiriendo sus datos correspondientes.

Una factura autorizada conserva emisor, receptor, importe y detalle originales. Si el cliente solicita identificación por elección propia, ingresala antes de presionar Sí: no se puede cambiar el receptor de un comprobante ya autorizado. Si ARCA está sin configurar o no confirma la respuesta, no se muestra una factura ficticia: se informa el estado y se conserva la venta.
