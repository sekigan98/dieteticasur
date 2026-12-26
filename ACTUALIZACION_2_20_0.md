# Dietética Sur 2.20.0

Este paquete contiene únicamente archivos nuevos o modificados sobre la versión completa 2.19.1. Conservá el resto del proyecto.

## Publicar la actualización

1. Hacé una copia del proyecto actual. Desde el panel podés descargar los respaldos de productos y de cada año de gestión.
2. Extraé este ZIP y reemplazá los archivos conservando sus carpetas. Incluí también las carpetas nuevas y el instalador de `public/downloads`.
3. Subí los cambios a tu repositorio. Netlify debe ejecutar el comando habitual: `npm run build`, publicar `out` y desplegar `netlify/functions`.
4. No se agregan variables de entorno ni se cambian las claves de acceso o de ARCA. Se utilizan los mismos almacenes de Netlify Blobs del proyecto.
5. Al terminar el despliegue, cerrá y volvé a abrir el panel para cargar los archivos nuevos. Si tenés ventas pendientes de sincronización, primero dejalas sincronizar en la ventana donde las cargaste.

## Gestión del local

Para instalar el panel desde un celular, también está el acceso en **Configuración → Instalar el panel**.

En celular, elegí **Gestión del local** en el selector superior «Ir a otra sección». El botón central inferior sigue siendo **Registrar venta**. En computadora, Gestión está en la barra lateral.

- **Proveedores:** nombre, teléfono, correo, domicilio y notas. El directorio es privado.
- **Compras:** elegí proveedor y artículos con control de stock. Cargá los gramos o unidades físicas recibidas y el costo total de cada línea. Los huevos se reciben en huevos individuales si sus presentaciones comparten ese stock. Con lotes, indicá código y vencimiento.
- Recibir una compra suma stock y guarda su costo por 100 g o por unidad física. **No cambia el precio de venta.** Si la compra no está pagada, queda pendiente y todavía no genera un gasto. Registrar el pago genera el gasto sin volver a sumar mercadería.
- **Clientes:** contactos reutilizables para próximas ventas. Los pedidos web guardan también su contacto en el directorio privado.
- **Fiados:** al registrar una venta, marcá «Dejar fiado» en Cobro y seleccioná un cliente guardado. Se descuenta stock una sola vez. Los cobros completos o parciales se cargan desde Gestión → Fiados; cada cobro genera un ingreso y un recibo propio. La venta original no vuelve a sumarse a los ingresos. Si se cobra al año siguiente, se registra el ingreso en el año real del cobro.
- Las compras y cobros vinculados se conservan como registros; no se editan desde el listado genérico de movimientos. Un fiado sin cobros puede anularse con confirmación y devolución del stock, siempre que su situación fiscal lo permita.

## Caja opcional y medio de pago habitual

La caja está **desactivada por defecto**. Podés usar todas las demás funciones sin abrirla.

Para activarla: **Ventas y gastos → Comisiones y presupuesto → Preferencias del local → Usar apertura y cierre de caja**. Guardá la configuración del año.

En **Gestión → Caja opcional** podés abrir con el efectivo que ya tenés y cerrar con el importe contado. Incluye los movimientos registrados durante la apertura y con esa misma fecha; no agrega ventas anteriores. De los pagos combinados, solo cuenta la parte en efectivo. Muestra entradas, salidas, esperado, contado y diferencia. Los movimientos de una caja cerrada quedan protegidos. Cerrá la caja antes de desactivar esta opción.

En la misma sección de preferencias podés elegir un medio de pago predeterminado. Es opcional y se puede cambiar o combinar en cada venta. Las preferencias y comisiones se configuran por año.

## Pedidos, descuentos y precios

Desde **Pedidos → Editar pedido pendiente** podés agregar o quitar productos, corregir cantidades y aplicar un descuento por monto fijo o porcentaje. El subtotal, el descuento y el total aparecen antes de guardar y en el PDF.

Los productos que ya estaban en el pedido conservan su precio acordado, aunque después aumente el catálogo. Los productos nuevos usan el precio vigente. La confirmación respeta ese mismo detalle. Si cambia la forma de venta o el producto deja de estar disponible, se pide revisar el artículo.

Al reemplazar un cupón por un descuento manual, se libera la reserva del cupón. Los códigos siguen reservándose al enviar el pedido, consumiéndose al confirmar y liberándose al rechazar.

## Contacto recordado en la tienda

En el carrito está **Recordar mis datos en este dispositivo**. Guarda nombre, teléfono y domicilio en el navegador para el próximo pedido. Podés desactivarlo o usar **Borrar datos guardados**. En un dispositivo compartido conviene desactivarlo. La preferencia no crea una cuenta ni comparte los datos con otros dispositivos.

## Internet intermitente

Si ya tenías abierto el panel con sus datos cargados, podés continuar ventas individuales simples mientras no hay conexión. Cada venta queda en una cola local, con la misma referencia de operación, y se sincroniza al recuperar Internet. El stock y el precio se verifican al sincronizar. Si algo cambió, la venta queda para revisar; no se fuerza un stock negativo ni un cobro distinto.

La cola se ve en el aviso de conexión. No borres los datos del navegador ni cambies de dispositivo antes de sincronizar. Los fiados, compras, cajas, pedidos y autorizaciones fiscales necesitan conexión. Abrir el panel desde cero sin Internet muestra una pantalla de reconexión; la instalación no convierte el sistema completo en una aplicación sin conexión.

## Instalar tienda y panel en Android o iPhone

Son dos aplicaciones web instalables, sin APK. La tienda se instala desde la página principal y el panel desde `/admin/`. Cada uno tiene su acceso propio.

- **Android:** tocá «Instalar tienda» o «Instalar panel». Si no aparece el diálogo, abrí el menú de Chrome y elegí «Instalar aplicación» o «Agregar a pantalla principal».
- **iPhone:** abrí la dirección en Safari, tocá Compartir → Agregar a pantalla de inicio. Activá «Abrir como app» si aparece.

Se mantienen los avisos de pedidos existentes. Nunca se guardan en la caché del service worker las respuestas privadas de la API o las facturas.

## Ticketera automática desde el celular

1. En **Gestión → Impresión automática**, descargá **Instalar-Dietetica-Sur-Ticketera.exe** en la PC del local.
2. Instalalo, elegí la impresora de Windows y su modo de impresión y hacé la prueba local. El instalador incluye los componentes de conexión; si falta .NET Framework 4.8, lo obtiene desde Microsoft.
3. Desde el panel generá un código de vinculación y escribilo en la app de Windows. Vence en diez minutos y sirve una sola vez.
4. Elegí esa PC en el panel y activá **Imprimir al finalizar ventas y pedidos cobrados**. Podés hacerlo desde el celular.
5. La PC debe permanecer encendida, conectada a Internet y con la app funcionando. El inicio automático en segundo plano puede activarse o desactivarse desde la app. Cerrar su ventana la deja junto al reloj; «Salir» sí la detiene.

Al elegir «Ahora no» para ARCA, se envía el comprobante no fiscal. Al emitir una factura autorizada en Producción, se envía la factura con CAE y QR. Los cobros de fiados tienen su propio recibo. La impresión no emite facturas nuevas.

Los trabajos sin PC conectada esperan hasta 24 horas. «Enviado a la impresora de Windows» confirma que Windows aceptó el trabajo, no la salida física del papel. Si se pierde esa confirmación, queda «Salida del papel sin confirmar» y no se repite solo. Revisá el papel y la cola de Windows antes de pedir otra copia desde «Trabajos recientes».

La aplicación usa una vinculación propia y puede revocarse desde el panel; no guarda tu contraseña administrativa. El instalador nuevo y sus fuentes corresponden a Dietética Sur, con destino fijo `https://dieteticasur.com.ar`.

## Organización visual

El panel agrupa los accesos por Día a día, Gestión, Catálogo y Tienda; en celular aparecen también agrupados dentro del selector. Se mantiene el botón central Registrar venta. Los formularios de compras, clientes y caja usan campos grandes y separación entre acciones.

El carrito de la tienda separa Tus datos, Entrega y Pago, con las aclaraciones como opción desplegable. El resumen final reúne total, descuento y botón de WhatsApp. Se mantienen el contacto recordado y su control de borrado. Los botones de cantidad tienen más superficie de toque, y el acceso para instalar la tienda queda junto a su marca en el pie de página.

## Validación de esta entrega

Pasaron 311 pruebas automáticas. Se verifican con almacenes locales aislados las compras, fiados, cobros entre años, comisiones, caja opcional, reservas, conservación de precios, descuentos, recuperación de escrituras y la cola de impresión. La compilación y el chequeo de tipos son parte de la revisión, junto con recorridos en navegador a 320, 390, 430, 768 y 1440 px, sin errores de JavaScript en esos recorridos. El lint terminó sin errores; conserva advertencias de estilo del proyecto.

El instalador Windows fue compilado y se ejecutaron sus 28 comprobaciones de formato, impresión y transporte. La salida en una ticketera física y la instalación real en un iPhone deben comprobarse en sus dispositivos. No se emitieron facturas reales ni se modificaron datos de producción para probar esta entrega.
