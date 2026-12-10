# Actualización vigente: 2.16.0

Para esta entrega, seguí [ACTUALIZAR_2_16_0.md](ACTUALIZAR_2_16_0.md). Es un parche de archivos nuevos y modificados sobre la versión **2.15.0** del ZIP adjunto. Corrige festividades y logo, y reorganiza el panel para móvil. No modifica registros, credenciales ni dependencias.

Las instrucciones siguientes se conservan como referencia de la entrega anterior.

---

# Dietética Sur 2.14.0 · Gestión desde el celular

## Instalar

El ZIP **SOLO_Modificados** es acumulativo: sirve para actualizar **2.12.0 o 2.13.0**. Copiá sus archivos respetando las rutas dentro de dietetica-sur/ y publicá como siempre. Incluí los archivos nuevos; no alcanza con reemplazar solamente Admin.tsx.

El ZIP **COMPLETO** contiene el proyecto integrado, sin dependencias instaladas ni datos de prueba. Para trabajar localmente: `npm ci`, `npm run dev`. Para compilar: `npm run build`.

La actualización no modifica las funciones del servidor, el formato de los datos ni las dependencias. Conservá la configuración y los almacenes del sitio existente.

## Cambios de esta versión

- **Accesos rápidos en celular:** Productos, Ventas, Stock y Categorías en la barra inferior. El selector superior sigue dando acceso a todas las secciones. Cambiar de sección vuelve al comienzo de la pantalla.
- **Ventas:** botones para registrar venta y gasto antes de los filtros; selector de período desplegable en celular. Fecha, descripción y cliente se agrupan en Datos de la venta; las notas son opcionales. En PC los campos permanecen desplegados.
- **Cobros:** en celular se muestran el medio principal y todos los medios con un importe cargado. El botón para combinar o editar medios permite ver los restantes. Ocultar campos vacíos no borra importes ni modifica las comisiones. Se conservan los atajos para asignar el total a un medio.
- **Movimientos:** tarjetas con acciones legibles, incluida la edición, y botones distribuidos en dos columnas en celular.
- **Stock:** búsqueda, filtros por control de existencias o presentaciones agotadas, indicadores y tarjetas por producto. Las variantes muestran sus cantidades por separado.
- **Ajustes de stock:** escribí la cantidad, tocá Aplicar cantidad y después Guardar catálogo. Un campo vacío o una cantidad inválida no reemplaza la existencia. En productos con lotes se muestra también el disponible para vender y se ajusta mediante Ajustar por lote, evitando cambiar el total sin actualizar sus lotes.
- **Categorías:** buscador, tarjetas con cantidad de productos y edición de un nombre por vez, con Aplicar nombre y Cancelar. Quitar una categoría conserva su confirmación y no elimina productos.
- **Catálogo:** acciones con texto en celular: Precios, Editar y Eliminar. Los avisos de vencimiento ocupan menos espacio y conservan sus cantidades de alerta.
- **Guardar desde stock o categorías:** si falta confirmar la revisión del catálogo publicado, la confirmación aparece al tocar Guardar catálogo. No hace falta buscar la casilla al final de la página. La barra de guardado aparece sobre los accesos rápidos.

También incluye los ajustes responsive de 2.13.0 para productos, variantes, lotes, vencimientos, importaciones, configuración, ARCA, reportes y comprobantes. Las tablas comparativas amplias conservan desplazamiento horizontal dentro de su propia zona.

## Validación

- 138 pruebas existentes aprobadas.
- Compilación de producción y comprobación TypeScript aprobadas.
- 238 comprobaciones de interfaz aprobadas sobre la exportación de producción en Chromium, además de revisión visual de capturas.
- Tamaños: 320×740, 375×812, 390×844, 430×932, 768×1024, 1024×768, 1440×1000 y 844×390.

Se comprobaron búsqueda y edición, cantidades vacías, ajustes de stock y variantes, acceso a lotes, filtros de agotados, creación/renombrado/cancelación y eliminación de categorías, medios de pago combinados, campos obligatorios dentro de desplegables, guardado de venta y pregunta de facturación, comprobante, navegación rápida y confirmación antes de guardar el catálogo publicado. Se recorrieron también las demás secciones administrativas y las revisiones de importación PDF/XLSX.

Estas pruebas emulan tamaños de pantalla; no equivalen a pruebas en celulares físicos ni a una validación exhaustiva de Safari. Se usaron datos y respuestas fiscales simuladas, sin emitir facturas ni acceder a la cuenta real de ARCA.

ESLint conserva los tres errores previos en los archivos tocados Admin.tsx y FinancePanel.tsx (enlaces y efecto de carga). Los componentes nuevos y los de stock, categorías y vencimientos no presentan errores de ESLint. No se cambiaron dependencias para esta actualización.

## Datos y ARCA

Se mantienen las funciones fiscales anteriores: configuración del emisor desde el panel, credenciales cifradas, perfiles separados, CSR, comprobación antes de habilitar y facturación automática al elegir Sí. La configuración y homologación real del comercio siguen siendo un paso independiente de esta actualización de interfaz.

Conservá ADMIN_SESSION_SECRET y, si existe, ARCA_CONFIG_ENCRYPTION_KEY: protegen la configuración fiscal guardada. Las instrucciones fiscales continúan en ARCA_SETUP.md.
