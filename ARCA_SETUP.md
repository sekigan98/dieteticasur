# Dietética Sur 2.12.0 · Configurar ARCA desde el panel

La integración emite Factura C para un monotributista, venta de productos y pesos argentinos. El formulario permite preparar y guardar la conexión desde la administración. No inicia sesión en ARCA ni solicita la clave fiscal.

## Camino recomendado desde cero

1. Entrá en **Administración → Facturación ARCA** y buscá **Configuración de ARCA**.
2. Elegí **Pruebas · sin validez fiscal**. Cada ambiente conserva su propio certificado y punto de venta.
3. Cargá CUIT del titular monotributista, número del punto de venta Web Services, razón social, domicilio, Ingresos Brutos e inicio de actividades. Podés guardar un borrador aunque todavía falte el certificado.
4. Abrí **Obtener un certificado nuevo desde este panel** y usá **Generar y descargar solicitud para ARCA**. Se descarga un archivo `.csr`. La clave privada se genera en el servidor, se cifra y se conserva allí.
5. Presentá esa solicitud mediante el trámite de certificados del ambiente correspondiente en ARCA. En homologación se usa WSASS; en producción, Administración de Certificados Digitales. Vinculá el certificado al servicio Facturación Electrónica mediante la autorización correspondiente. Verificá también el punto de venta específico para Web Services.
6. Cargá el certificado emitido por ARCA en **Certificado emitido por ARCA** y guardá. Si generaste la solicitud en el panel, la clave ya está guardada: no necesitás cargar otro archivo de clave.
7. Usá **Probar conexión con ARCA**. La prueba solicita el acceso y verifica que el punto de venta figure habilitado. No emite una factura.
8. Con la comprobación correcta, usá **Activar emisión de prueba**. Registrá una venta de prueba en un entorno de datos de prueba y elegí Sí en el cartel de facturación. Verificá número, CAE y PDF de homologación.
9. Para la operación real, prepará el perfil **Producción · facturas reales** con su propio certificado y punto de venta. Repetí la comprobación, marcá la confirmación de facturas reales y usá **Activar facturación real**. La primera emisión real debe corresponder a una venta real verificada.

El alta del punto de venta y las autorizaciones del certificado siguen realizándose en ARCA. Guardar datos o generar una solicitud en el panel no completa esos trámites. Un punto de venta de Comprobantes en línea no debe asumirse válido para Web Services.

Documentación oficial:

- https://www.arca.gob.ar/ws/documentacion/certificados.asp
- https://www.arca.gob.ar/ws/documentacion/wsaa.asp
- https://www.arca.gob.ar/ws/documentacion/ws-factura-electronica.asp
- https://www.arca.gob.ar/fe/emision-autorizacion/solicitud-autorizacion.asp

## Si ya tenés certificado y clave privada

Cargá ambos archivos desde el formulario: certificado `.crt`, `.cer` o `.pem`; clave privada RSA PEM `.key` o `.pem` sin contraseña. Cada archivo admite hasta 32 KB. El certificado CRT puede estar en formato PEM o binario DER.

El servidor comprueba que los archivos sean válidos, que el certificado esté vigente y que corresponda con la clave. Después es necesario probar la conexión con ARCA para comprobar su autorización efectiva.

Si dejás los archivos vacíos, se conservan los que ya estaban guardados. El panel muestra si hay credenciales y la vigencia del certificado; no vuelve a mostrar ni descargar su contenido. Si estás renovando un certificado y conserva la misma clave, podés cargar solamente el certificado nuevo.

La opción **Generar otra solicitud** reemplaza únicamente la solicitud y clave pendientes; el certificado activo se conserva hasta que cargues correctamente la nueva pareja. El certificado que obtengas debe corresponder a la solicitud que quedó guardada.

## Guardado, comprobación y activación

- Pruebas y producción se guardan por separado. Preparar un perfil no cambia automáticamente el ambiente activo de las ventas.
- Al modificar datos del emisor o sus credenciales, la emisión de ese perfil queda pausada y la comprobación anterior deja de ser válida.
- Para habilitar un perfil se requiere una conexión correcta con esos mismos datos, comprobada en los últimos 30 minutos. Una vez activado, la emisión no se pausa automáticamente por el transcurso de ese plazo; el certificado debe seguir vigente.
- Producción requiere marcar la confirmación de que se emitirán comprobantes reales. Este paso no emite una factura por sí solo.
- Podés pausar la emisión o seleccionar un ambiente con la emisión pausada. Las ventas comerciales siguen registrándose.
- El guardado verifica la versión para evitar que dos ventanas sobrescriban sus cambios.
- Mientras una solicitud fiscal está en curso no se permite cambiar la configuración. Si el intento terminó pero quedó una factura pendiente, se permite renovar y comprobar las credenciales del mismo emisor y punto de venta para recuperar su resultado; no se permite cambiar de emisor, datos fiscales ni ambiente.
- Una factura que estaba iniciándose cuando cambia la configuración se rechaza antes de emitir; al reintentar usa los datos actuales.

## Protección de las credenciales

Los datos y archivos se guardan cifrados con AES-256-GCM en un registro privado separado del catálogo. La clave de cifrado se deriva en el servidor usando `ARCA_CONFIG_ENCRYPTION_KEY`, si existe, o el `ADMIN_SESSION_SECRET` que ya protege el panel. No se guardan credenciales en el código público ni en el almacenamiento local del navegador. Las respuestas del formulario excluyen certificados y claves privadas; la solicitud CSR descargable contiene la clave pública y los datos del solicitante.

No hace falta agregar una nueva variable para usar el formulario si el acceso al panel ya está configurado correctamente. **Conservá la clave de protección del servidor**. Si la cambiás o la eliminás sin migrar los datos, el sistema no podrá descifrar la configuración guardada y fallará sin sobrescribirla. La recuperación requiere restablecer esa misma clave o realizar una migración preparada. Si elegís una clave específica opcional, configurala antes del primer guardado.

Las variables fiscales antiguas siguen siendo compatibles mientras no exista un perfil guardado para ese ambiente. Después del guardado, el panel usa el perfil privado persistido. Conservar `ADMIN_PASSWORD` y la clave de protección continúa siendo necesario en Netlify; los datos fiscales se administran desde el formulario sin un nuevo despliegue por cada cambio.

La clave fiscal se usa solamente en el portal de ARCA. No la cargues en este formulario ni envíes claves privadas o archivos con secretos por chat.

## Facturación automática y límites

Después de guardar una venta individual aparece **¿Desea facturar esta venta?**. **Sí** solicita directamente Factura C a consumidor final usando el importe y detalle guardados. **No** conserva la venta y termina sin emitir desde el panel. La factura se guarda cuando ARCA devuelve una autorización; no se fabrican CAE ni se vuelve a registrar el cobro o descontar stock.

Para consumidor final sin identificar se usan DocTipo 99, DocNro 0 y condición de IVA 5. El PDF muestra A CONSUMIDOR FINAL. Si la identificación es obligatoria por el importe, el servidor pide datos antes de reservar numeración. Para informar CUIT/DNI por solicitud del cliente, elegí esa opción antes de emitir. Un comprobante autorizado no permite cambiar después su receptor.

Según la información oficial consultada el 07/12/2026, desde $10.000.000 inclusive se requiere identificar al consumidor final. Fuente: https://www.arca.gob.ar/fe/emision-autorizacion/datos-comprobantes.asp . Nombre y domicilio de consumidor final pueden completarse con NR. El umbral existente se conserva y puede actualizarse en la configuración del servidor si cambia la normativa.

Los reintentos recuperan el mismo número reservado. Si ARCA o la red no permiten confirmar el resultado, se conserva el estado pendiente y se informa el error. Las ventas con comprobante autorizado quedan protegidas contra edición o anulación; **esta versión no emite notas de crédito**. Tampoco incluye factura A/B, servicios, exportación, CAEA ni emisión fiscal sin conexión. La fecha de emisión es la fecha actual de Argentina y el total es el bruto de la venta, sin descontar comisiones.

## Verificación de la entrega

El desarrollo se verifica con certificados de prueba, comprobaciones criptográficas y respuestas controladas. Falta probar la cuenta fiscal real del comercio y realizar la homologación con sus credenciales. No se emitieron facturas reales ni se cargaron credenciales reales durante esta entrega. La revisión visual interactiva quedó pendiente por falta de acceso del navegador al servidor local.
