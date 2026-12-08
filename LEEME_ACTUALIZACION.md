# Dietética Sur 2.12.0 · Configuración de ARCA en el panel

## Instalar

El ZIP SOLO_Modificados es acumulativo desde la base 2.10.0 con sitemap y puede aplicarse también sobre 2.11.0, 2.11.1 o 2.11.2. Reemplazá respetando `dietetica-sur/`. No borres los almacenes de Netlify ni cambies las variables actuales de acceso al panel.

El ZIP COMPLETO contiene el código integrado. Las ventas, fotos y datos guardados del sitio siguen en los almacenes existentes. Para una prueba local usá `npm ci`, configurá el acceso local y ejecutá `npm run dev`.

## Qué cambió

En Administración → Facturación ARCA se incorpora el formulario para CUIT, punto de venta, razón social, domicilio, Ingresos Brutos e inicio de actividades, carga de certificado/clave, generación de solicitud CSR, prueba de conexión y activación o pausa de emisión. Pruebas y producción tienen perfiles separados.

Las credenciales se cifran en el servidor usando una clave derivada de la protección del panel. La clave privada no vuelve al navegador en las respuestas. Si el panel genera la solicitud, conserva la clave correspondiente y luego alcanza con cargar el certificado emitido por ARCA.

Leé `ARCA_SETUP.md`. Los trámites de certificado y punto de venta siguen haciéndose en ARCA. La activación real requiere una conexión verificada y una confirmación explícita. Una modificación de datos o credenciales pausa ese perfil hasta comprobarlo de nuevo.

Se mantienen la facturación automática al elegir Sí, el registro único de la venta, los lotes, campos personalizados, vencimientos, alertas y protecciones del historial fiscal. No incluye notas de crédito. Las pruebas del desarrollo usan respuestas controladas y no sustituyen la homologación real del comercio.

## Conservación de la clave de protección

Mantené `ADMIN_SESSION_SECRET` o la clave específica `ARCA_CONFIG_ENCRYPTION_KEY` si la definiste. No la cambies sin preparar la migración del registro cifrado. Los datos fiscales se pueden administrar desde el panel sin agregar variables nuevas si el acceso actual ya está configurado.

## Validación

Se comprueban cifrado e integridad, acceso privado, ausencia de secretos en respuestas, correspondencia y vigencia de credenciales, CSR, perfiles separados, conexión antes de activar, confirmación de producción, cambios simultáneos y uso efectivo de la configuración guardada al facturar. Resultado: **138 pruebas automáticas aprobadas y compilación de producción aprobada**. La revisión visual interactiva queda pendiente y todavía falta homologar la cuenta fiscal real del comercio.

Se conservan las versiones compatibles de dependencias de la entrega anterior. Persisten avisos heredados en la cadena de importación Excel; esta entrega no constituye una auditoría integral de seguridad.
