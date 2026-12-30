# Dietética Sur 2.23.0 — SEO local y comodidad del panel

Actualización sobre el código de la versión 2.22.2 del repositorio `sekigan98/dieteticasur`, commit `0df137f`. El ZIP contiene solamente archivos nuevos y modificados, respetando sus carpetas.

## Cómo aplicarla

1. Descomprimí el ZIP y subí sus archivos a la raíz de tu repositorio de Dietética Sur, conservando las rutas `app/`, `components/`, `lib/`, `public/`, `tests/` y `docs/`. Incluí los archivos nuevos, `package.json` y `package-lock.json`.
2. **Eliminá del repositorio `public/downloads/Instalar-Dietetica-Sur-Ticketera.exe`.** Es el EXE heredado que quedó en la copia subida a GitHub. La descarga actual es el MSI; el sitio ya redirigía la URL del EXE. La lista está también en `docs/ARCHIVOS_A_ELIMINAR_2_23_0.txt`. Un ZIP no puede borrar automáticamente ese archivo del repositorio.
3. Confirmá los cambios en GitHub y esperá que Netlify termine de desplegar. No se agregan variables de entorno.
4. Abrí la página principal y `/admin/`. Si usás la web instalada, cerrala y volvé a abrirla para cargar la actualización.
5. Seguí `docs/Guia_Google_Dietetica_Sur.md` para hacer los cambios en tu ficha y solicitar la revisión de la página en Search Console.

No subas carpetas de instalación o datos de pruebas. La nueva `.gitignore` evita incluir `node_modules`, `.next`, `out`, datos locales y archivos `.env` por accidente.

## Qué cambia

- Título y descripción que explican la actividad y la ubicación: **Dietética Sur en Mar del Plata | Productos naturales**.
- Datos estructurados de empresa local con dirección y WhatsApp tomados de la misma configuración pública que muestra la tienda. No se inventan valoraciones ni precios.
- Primera carga sin artículos o precios de la lista inicial. Muestra una espera breve y luego el catálogo guardado. Si falla la conexión, permite reintentar y conserva el carrito.
- Portada más clara, preguntas frecuentes y un bloque de ubicación y horarios con accesos a Maps y WhatsApp.
- Selector de categorías en celular y un botón para limpiar la búsqueda y la categoría juntas.
- Apartado administrativo **Google y difusión**, con datos copiables del local, una descripción para la ficha y accesos a Google y Search Console. Copiar muestra confirmación; si el navegador no permite hacerlo, ofrece el texto para seleccionarlo.
- Configuración ordenada con contacto y entregas antes de la decoración. Filtros del catálogo administrativo con limpieza en un toque.
- Sitemap con la página de privacidad y un enlace a privacidad desde el pie de la tienda.
- Actualización del caché de recursos públicos de la web instalable.

Los cambios de Google se hacen desde la cuenta que administra la ficha: este panel no guarda cambios en Google ni tiene acceso a sus estadísticas privadas. Actualizar la web no asegura el primer lugar en las búsquedas.

## Ticketera

La aplicación de Windows conserva su versión **2.22.2** y su MSI actual. Esta entrega actualiza la web; no requiere reinstalar la ticketera. La comprobación del instalador verifica su versión contra el código de Windows, de forma independiente de la versión de la web.

## Comprobaciones

Consultá `docs/VALIDACION_2_23_0.md`. La entrega pasó compilación, revisión de tipos, pruebas automáticas y comprobaciones de navegación y tamaños de pantalla en un entorno local aislado.
