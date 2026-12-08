# Dietética Sur 2.13.0 · Panel para PC, tablet y celular

## Instalar

El ZIP SOLO_Modificados contiene únicamente los cambios respecto de **2.12.0 · ARCA desde el panel**. Copiá los archivos respetando las rutas dentro de dietetica-sur/ y publicá como siempre. Incluí los archivos nuevos: app/admin/admin.css, components/PanelNavigation.tsx y components/ReportTable.tsx.

El ZIP COMPLETO contiene el proyecto integrado. No incluye dependencias instaladas ni datos de prueba. Conservá la configuración y los almacenes del sitio existente. No se necesitan migraciones de datos ni cambios de contraseñas, certificados o claves.

Para ejecutar localmente: npm ci y npm run dev. Para compilar: npm run build.

## Mejoras

- Botones de navegación en escritorio y selector nativo de secciones en celular. El menú principal permanece accesible al desplazarse.
- Cabecera móvil compacta, títulos por sección, textos más legibles y acciones principales con áreas táctiles de al menos 44 píxeles.
- Formularios de productos, variantes, stock, categorías, lotes, campos privados, comisiones y ARCA adaptados al ancho disponible.
- Tarjetas para productos, vencimientos y facturas en celular. La revisión editable de productos importados usa tarjetas también en tablet.
- Reportes y ranking con columnas comparativas dentro de su propia zona desplazable, con indicación y acceso por teclado.
- Registro de ventas con productos, importes manuales y medios de pago adaptado a pantallas angostas.
- Ventanas con altura limitada al área visible, desplazamiento interno y cabecera con cierre accesible. Incluye los comprobantes en pantallas de poca altura.
- Barra inferior para guardar el catálogo cuando hay cambios pendientes en celular. Los errores de guardado reciben el foco. Se conserva la confirmación de revisión antes de publicar.
- La hoja nueva se carga desde la página administrativa y usa selectores del panel; la tienda pública conserva su diseño.

## Validación

**138 pruebas existentes aprobadas**, **compilación de producción y TypeScript aprobadas** y **213 revisiones interactivas de interfaz aprobadas** sobre la exportación de producción en Chromium.

Tamaños comprobados: 320×740, 375×812, 390×844, 430×932, 768×1024, 1024×768, 1440×1000 y 844×390.

Se recorrieron el acceso, filtros, productos, variantes, campos privados, lotes, precios, vencimientos, stock, categorías, revisión de importación de productos, configuración de tienda y ARCA, consulta de factura, resumen financiero, movimientos, ranking, revisión de XLSX, comisiones, registro de venta, importe manual, elección de facturación, comprobante no fiscal y guardado del catálogo.

Se revisaron anchos de página, campos y ventanas. Las tablas financieras anchas conservan desplazamiento interno intencional. Estas pruebas emulan tamaños de pantalla: no equivalen a pruebas en dispositivos físicos ni a una validación exhaustiva de Safari. Se usaron datos y respuestas fiscales simuladas, sin emitir facturas ni consultar la cuenta real de ARCA.

ESLint general conserva 14 errores heredados de la versión anterior, en enlaces, efectos de React, importación Excel y el archivo PDF de terceros. La comparación de los archivos modificados con 2.12.0 no detectó nuevos errores de ESLint. No se cambiaron dependencias.

## Datos y ARCA

No se modificaron las funciones del servidor ni el formato de los datos. Se mantienen las funciones de 2.12.0: emisor desde el panel, credenciales cifradas, perfiles separados, CSR, comprobación antes de habilitar y facturación automática al elegir Sí.

Conservá ADMIN_SESSION_SECRET y, si existe, ARCA_CONFIG_ENCRYPTION_KEY: protegen la configuración fiscal guardada. La homologación real del comercio sigue siendo independiente de esta mejora visual. Las instrucciones fiscales continúan en ARCA_SETUP.md.
