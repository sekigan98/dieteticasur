# Dietética Sur 2.19.0 — Revisión visual y operativa

Actualización basada exactamente en el ZIP del proyecto 2.18.0 recibido (commit de origen eeb876eaa73312b5ca7dd9c536bdb22f961bba0f).

## Instalar en producción

1. Conservá la versión actual del código y terminá de guardar cualquier catálogo o venta que esté abierto en una pestaña.
2. Descomprimí el ZIP de **solo modificados**. Copiá el contenido de la carpeta `dieteticasur-main` sobre la raíz existente del proyecto, respetando las rutas y reemplazando los archivos incluidos. No se necesita eliminar ningún archivo.
3. Subí al mismo repositorio y verificá que Netlify complete la compilación y el despliegue. Recargá el panel y la tienda. El ZIP completo se ofrece también como respaldo del código actualizado.
4. Verificá acceso, catálogo, stock, una venta habitual y el estado de ARCA antes de usar el sistema durante el horario de atención.

No agrega dependencias, variables de entorno, servicios ni migraciones; no modifica las funciones del servidor, el almacenamiento de Netlify, las fórmulas de comisiones, las reservas, el cálculo de stock ni la implementación de Factura C. Tampoco elimina datos ni cambia el dominio.

## Cambios diarios

- **PC:** navegación lateral agrupada por mostrador, catálogo y tienda, encabezado fijo, botón de venta integrado al menú y administración de productos con páginas de 40 filas. La búsqueda y el ajuste de precios abarcan todos los resultados del filtro, no solamente la página visible.
- **Celular:** se conserva la barra inferior con Productos, Pedidos, Registrar venta, Stock y Ventas y gastos. En Pedidos los filtros y ajustes de avisos son desplegables; el estado y el total se distinguen visualmente. Se mejoraron tarjetas, botones y el editor de cobro para reducir desplazamientos.
- **Catálogo:** el botón Nuevo producto queda junto al título, la búsqueda por lectora no ocupa espacio cuando está cerrada y la publicación se administra desde Configuración. Cuando hay un borrador, queda visible el acceso Guardar catálogo incluso al pasar a otra sección. Los cambios se aplican al borrador antes de guardar; esta protección no se elimina. En cada revisión del catálogo publicado se solicita confirmar precios, unidades y disponibilidad.
- **Ventas, gastos y facturación:** tarjetas y estados más legibles; ventas en curso plegables, historial que carga 50 movimientos adicionales sin el antiguo límite de 300, títulos menos repetidos y modales con tipografía y controles más uniformes. Se conserva el flujo de facturación posterior a una venta.
- **Tienda pública:** misma identidad visual, fotos, logo y decoraciones. Tarjetas de productos, búsqueda, categorías, carrito y controles de cantidades mejorados; a 320 px el catálogo pasa a una columna. Recibir pedidos sigue funcionando con WhatsApp.

## Correcciones técnicas

- El acceso automático de una sesión valida primero que se haya recuperado el catálogo guardado. En caso de fallo de conexión queda en la pantalla de acceso, en vez de permitir trabajar sobre la semilla local.
- La lectora HID reconoce el editor de ventas actual. Se bloquea mientras está abierto otro diálogo o se escribe en un campo; si agrega otro producto durante el cobro, vuelve al detalle para revisar el nuevo total.
- Guarda los movimientos con un bloqueo inmediato contra envíos repetidos en el cliente, además de la idempotencia ya existente en el servidor.
- El historial financiero puede cargar más resultados del filtro; las consultas de otros años se refrescan después de operaciones guardadas.
- Las respuestas tardías al cargar más pedidos no sobrescriben otros filtros. Los conflictos al actualizar stock tras una venta se muestran para revisión, en lugar de quedar solo como mensaje.
- Los diálogos de edición usan identificadores de título únicos y mejoran el manejo del foco. El carrito incluye los selectores de entrega y pago en su navegación por teclado.
- Un catálogo publicado vacío se muestra vacío. No se sustituye por los productos de demostración; si no está publicado, la vista ilustrativa conserva los ajustes guardados.

## Validación en entorno de prueba

- `npm test`: **295 pruebas aprobadas**, sin fallos.
- `npm run build`: compilación de producción y TypeScript correctos.
- `npm run lint`: 0 errores, 95 advertencias no bloqueantes. No se realizó una refactorización general de tipado, imágenes o dependencias de efectos.
- Navegación revisada en escritorio y móvil, con comprobaciones de desbordamiento a 320, 390, 768, 1024, 1040 y 1440 px en las pantallas ejercitadas.
- Catálogo: búsqueda, paginación, edición, conservar el borrador al cambiar de sección, revisión de publicación y guardado real en entorno local.
- Venta local: 137 g, pausa, retomado, ráfaga de lectora simulada de 100 g y confirmación. Existencias físicas pasaron de 1000 a 763 g; se abrió la pantalla de facturación.
- Tienda: pedido local, edición posterior de 100 g a 123 g, registro del cobro y descuento de stock de 763 a 640 g. La API se probó localmente; la salida a WhatsApp se redirigió en la prueba para no enviar mensajes reales.
- Comprobación de sesión válida con API de catálogo inaccesible, y catálogo público publicado pero vacío. No hubo excepciones de JavaScript en los recorridos descritos.

Las pruebas no utilizaron el catálogo, las ventas, la cuenta de WhatsApp ni los certificados de ARCA de producción. La autorización real de ARCA, las impresoras físicas y la lectora USB física requieren una prueba en el comercio. La suite existente ejercita facturación simulada, concurrencia, stock, reservas, PDF y cobros, pero no sustituye una validación real. No se actualizó ninguna dependencia ni se desplegó al sitio en producción.

El ZIP no contiene `node_modules`, datos de prueba, cachés, credenciales, compilados ni configuraciones privadas. El manifiesto enumera los archivos nuevos/modificados y sus hashes SHA-256 (no incluye su propio hash).
