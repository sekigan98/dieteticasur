# Dietética Sur 2.15.0 · Tienda y gestión del local

Esta entrega adapta funciones de la tienda de Deltha a la web individual de Dietética Sur. Conserva su identidad, ventas por gramos, variantes, fotos, categorías, comisiones, finanzas, lotes y Factura C. No agrega suscripciones de Deltha, agentes ni creación de otros comercios.

## Actualizar en Netlify

1. Descargá el respaldo del catálogo y de los años de gestión desde el panel actual. Conservá el código 2.14.0.
2. El ZIP COMPLETO contiene la raíz del proyecto dentro de `dietetica-sur`. El ZIP SOLO_Modificados es la diferencia exacta respecto de 2.14.0. Usá el completo si tu base es otra. Si modificaste el código por tu cuenta después, compará antes de reemplazar.
3. Subí al mismo repositorio y mantené el mismo sitio de Netlify. No crees otro sitio: el catálogo, los años y las imágenes están en sus registros privados de Netlify Blobs.
4. Conservá ADMIN_PASSWORD, ADMIN_SESSION_SECRET y la protección/configuración de ARCA. Cambiar estas claves sin migrar puede impedir leer los certificados guardados. Ninguna clave real está dentro del ZIP.
5. Mantené `npm run build`, publicación `out`, funciones `netlify/functions` y Node 22. Netlify debe desplegar también las funciones: subir solo el HTML compilado no instala la recepción de pedidos.
6. Esperá que termine el despliegue y abrí `https://dieteticasur.com.ar/admin/`. Ingresá con la contraseña administrativa que ya usás. No tiene la cuenta de operador, Google ni el autenticador del servicio Deltha.

No hace falta una base SQL, Render, Mercado Pago ni Resend para estas nuevas funciones de la tienda individual. Continúa usando Netlify Blobs. No se borran datos al desplegar.

## Qué configurar en el panel

### Tienda y entregas

- Revisá las vistas de Computadora y Celular. Muestran el borrador; no lo publican ni generan pedidos. Podés ampliar la vista y cerrarla con Escape.
- Elegí si usar animaciones suaves. Se respeta la preferencia de reducir movimiento; la decoración estacional continúa en su sección.
- Cargá solo el @usuario de cada red; dejá vacío lo que no querés mostrar. Instagram parte del usuario habitual de Dietética Sur.
- Elegí los medios de pago que ofrecés y los puntos de retiro/envíos con sus aclaraciones. El cliente verá únicamente los habilitados. Al configurar esta lista, reemplaza las opciones antiguas de feria/Uber del carrito.
- Guardá los cambios. Las comisiones de cada cobro continúan en Ventas y gastos; elegir Efectivo o Tarjeta en el carrito no acredita un pago.
- El WhatsApp predeterminado nuevo es 5492236672319. Si ya tenés un número guardado, se conserva: revisalo en esta pantalla antes de publicar.

### Pedidos de la web

1. El cliente arma el carrito, elige pago y entrega, completa sus datos y toca Guardar pedido y abrir WhatsApp.
2. Primero queda un pedido pendiente con su referencia en el registro privado del local. Después se abre WhatsApp con el detalle. El pedido existe aunque el cliente todavía no haya enviado ese mensaje.
3. **Ese paso no cobra, no reserva ni descuenta stock.** Revisá disponibilidad y coordiná con el cliente. Otro comprador podría comprar el stock antes.
4. En Pedidos, buscá por mes, estado o cliente y revisá el detalle. Si no se concreta, rechazalo: no genera movimientos de stock.
5. Cuando recibas el dinero, elegí Confirmar cobro y venta, la fecha y el medio real del cobro. Confirmá el pago. Se crea una venta y se descuenta el stock una sola vez, con las comisiones configuradas para ese medio.
6. Si cambió el precio o la presentación desde el pedido, el panel señala el producto y frena la confirmación. Coordiná el cambio con el cliente y resolvelo desde Ventas; no se cobra otra cifra en silencio.
7. Ante una respuesta interrumpida, usá Comprobar la misma venta. El sistema recupera el registro asociado; no crees otra venta para reintentar.
8. Si querés facturar, abrí esa venta en Ventas y gastos → Movimientos → Facturación ARCA. Confirmar el pedido no emite una factura automáticamente.

El listado muestra 50 pedidos por página y permite cargar más y descargar los cargados. Conserva los datos privados necesarios para gestionar el pedido. La página pública de privacidad explica el uso. No uses esos contactos para publicidad sin autorización. No borres registros de finanzas o stock para arreglar un pedido pendiente.

### Códigos de barras y vencimientos

En Productos podés buscar un código o abrir un producto nuevo al escanear uno desconocido. Completá nombre, precio y unidad antes de guardarlo. El código también puede escribirse y corregirse manualmente; conserva ceros iniciales. Para diferentes presentaciones, cargá un código en cada variante. No se permite asignar un mismo código a productos distintos.

La lectora debe funcionar como teclado USB y terminar el escaneo con Enter. En Ventas, el campo Escanear código agrega la presentación; los gramos o cantidades se ajustan según corresponda. No se consulta una base externa para adivinar nombre o precio.

Para una fecha única, cargá Fecha general de vencimiento en el producto con stock. Para varias fechas, usá lotes. Vencimientos ordena primero los más próximos y deja de avisar cuando no hay existencias. El aviso del navegador requiere permiso y el panel abierto; no promete avisos con la web cerrada ni envía correos.

Un cambio inválido de unidad muestra el producto y presentación concretos. Revisalo desde el botón del error. El borrador y los demás productos se conservan; podés descargarlo antes de recargar. La unidad del stock histórico no se convierte automáticamente.

### Ticketera USB en Windows

1. Instalá el controlador de la marca y modelo e imprimí una prueba desde Windows.
2. En Tienda y entregas → Ticketera en esta PC, elegí 58 mm, 80 mm o A4. Marcá que está instalada, probá la impresión y elegí si preguntar al terminar una venta.
3. Al terminar la venta y elegir No a facturar, se ofrece el comprobante no fiscal si activaste la pregunta. También podés reimprimir desde Movimientos.
4. Al facturar, esperá la autorización con CAE. En el resultado tenés Imprimir en ticketera, además del PDF. El ticket fiscal incluye emisor, receptor, detalle, CAE y QR. Las pruebas llevan su aviso sin validez fiscal.
5. En el cuadro de impresión, elegí la ticketera, el mismo papel, escala 100% y desactivá encabezados/pies del navegador. La preferencia se guarda en esa PC y navegador.

La web no detecta la conexión USB ni confirma la salida del papel. Siempre abre el cuadro de impresión; no incluye impresión silenciosa ni un controlador fiscal. Imprimir una factura autorizada en una ticketera común no convierte el equipo en controlador fiscal. No se debe emitir otra factura para reimprimir.

### ARCA

La configuración incluye una guía desplegable, adaptada a los nombres de este panel, con enlaces oficiales para punto de venta, certificado y autorización. Se mantienen separados pruebas y facturación real. No ingreses tu clave fiscal en la tienda. Dietética Sur sigue emitiendo Factura C; las funciones SaaS para otros tipos de contribuyente no cambian el encuadre de este local.

## Revisión después de instalar

Probá un pedido propio, rechazalo y verificá que no baje stock. Luego registrá una venta de prueba administrativa con cantidades controladas, verificá su stock y anulala desde el flujo previsto si corresponde; evitá comprobantes fiscales reales durante esta comprobación. Revisá pagos/entregas en el carrito, el número de WhatsApp, las vistas móviles y una impresión desde tu PC.

Esta entrega se verificó localmente con datos de prueba, sin cobrar ni emitir en ARCA. No garantiza ausencia absoluta de fallos ni verifica a distancia el controlador de tu ticketera. Las notas de crédito fiscales continúan fuera del alcance del facturador individual actual; una venta fiscal protegida se conserva y no debe borrarse desde finanzas.
