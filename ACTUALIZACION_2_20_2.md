# Dietética Sur 2.20.2 · Instalación móvil y gastos

Este ZIP contiene únicamente archivos nuevos o modificados sobre la versión completa 2.19.1. Incluye también 2.20.0 y 2.20.1, por lo que reemplaza sus ZIP anteriores y puede aplicarse sobre cualquiera de esas versiones conservando las demás carpetas del proyecto.

## Compras y proveedores

- Guardar un proveedor es guardar su contacto: no genera un gasto por sí solo.
- Recibir una compra actualiza el stock y sus costos. Si está pendiente de pago, todavía no suma un gasto.
- Al marcarla como pagada, se registra un único gasto en **Ventas y gastos → Movimientos**, con categoría **Mercadería** y el nombre del proveedor como descripción. Se puede consultar tanto en el resumen diario como en el mensual, semanal o por fechas.
- Los reintentos de la misma operación no duplican gasto ni stock. Tampoco permite marcar una compra como pagada dos veces.
- Las descripciones anteriores se conservan; el nombre sin el prefijo «Compra» se utiliza en las nuevas compras pagadas.

En **Cargar gasto**, primero se elige la categoría y después se escribe la descripción. Para **Mercadería**, escribí el nombre del proveedor. Para otras categorías, escribí el concepto: por ejemplo, «Alquiler del local».

La descripción sigue siendo texto libre y no exige crear una ficha de proveedor. Este gasto manual no carga stock ni crea otra compra. **Si ya registraste la compra como pagada desde Compras, no la vuelvas a ingresar a mano como gasto.**

## Instalar panel y tienda

- Las invitaciones del sitio se muestran únicamente en Android, iPhone y iPad. No se muestran en PC, aunque la ventana sea angosta.
- El acceso al panel queda en **Configuración → Instalar el panel**. La tienda conserva su acceso propio al pie de página.
- Al abrir la aplicación instalada se oculta toda la invitación, incluido el grupo de Configuración.
- En Android se consulta la instalación de la PWA cuando el navegador lo permite y se recuerda su confirmación. También se actualiza la vista al instalar, volver a la página o cambiar al modo de aplicación.
- El panel y la tienda conservan identidades y preferencias de instalación separadas.
- Cerrar las instrucciones con **Entendido** no marca la app como instalada. **Ya la instalé** oculta el acceso en ese navegador y recuerda la elección.
- Safari no ofrece una comprobación universal de instalación desde una pestaña normal. Si ya agregaste el icono y seguís usando Safari en lugar de abrir ese icono, podés usar **Ya la instalé**. El almacenamiento de la app de iPhone puede estar separado del de Safari.
- Si Android vuelve a ofrecer una instalación tras desinstalarla, el acceso permite reinstalar. En iPhone sigue disponible la instalación desde el menú Compartir del navegador.

Ocultar las invitaciones de instalación en PC no desactiva las notificaciones de pedidos ni el worker del panel. Los pedidos y ARCA siguen necesitando conexión; se mantiene la recuperación de ventas simples del panel abierto.

También se corrigió una lectura de preferencias de impresión que podía interrumpir la apertura del panel si el navegador bloqueaba el acceso al almacenamiento local. Las opciones que necesitan guardar datos siguen informando esa restricción.

## Aplicar

Reemplazá los archivos conservando sus rutas, publicá el proyecto por el procedimiento habitual y cerrá y volvé a abrir el panel y la tienda para cargar la versión nueva. No hay variables nuevas ni cambios en certificados de ARCA. La aplicación de ticketera de Windows conserva su versión 2.20.0 y no requiere reinstalarla por esta corrección.

## Verificación

Pasaron **321 pruebas automáticas**, incluida la creación de gastos desde compras, la prevención de duplicados y el guardado de descripciones manuales. La compilación de producción y el chequeo de tipos finalizaron correctamente. El lint no presenta errores y presenta 103 advertencias de estilo del proyecto.

Las verificaciones de interfaz simulan Android, iPhone, iPad y PC: accesos independientes, instalación confirmada o descartada, modo aplicación, detección de una instalación previa y gastos con descripción libre. No sustituyen una prueba en un iPhone físico ni emiten facturas reales.
