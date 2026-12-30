# Validación — Dietética Sur 2.23.0

Fecha: 29 de diciembre de 2026. Base: versión 2.22.2, commit `0df137f` del repositorio de Dietética Sur.

## Comprobaciones realizadas

| Comprobación | Resultado |
| --- | --- |
| `npm run build` | Correcto, exportación estática y comprobación de TypeScript completadas |
| `npm run lint` | 0 errores; 102 advertencias del repositorio |
| `node --test --test-concurrency=1 tests/*.test.mjs` | 343 pruebas aprobadas, 0 fallidas |
| `git diff --check` | Sin problemas de formato |
| Navegación en Chromium | Sin errores de ejecución capturados |
| Desbordes horizontales | 24 comprobaciones aprobadas |

## Alcance de la revisión de pantallas

- Tienda, catálogo administrativo y nuevo apartado de Google a 320, 360, 390, 768, 1024 y 1440 píxeles.
- A 390 píxeles, además: configuración, editor de producto, registro de venta, filtro del catálogo, carrito y contacto del local.
- Filtrar frutos secos, editar una cantidad de 200 g, agregar el producto y comprobar el total del carrito.
- Copiar datos del local, incluyendo la alternativa manual cuando el navegador rechaza el portapapeles.
- Confirmar que la dirección y el teléfono del marcado local coinciden con la configuración pública cargada.

Se usó un navegador Chromium con tamaños de celular, no un iPhone físico ni Safari. Esto comprueba los casos indicados; no implica una garantía sobre todos los dispositivos existentes.

## Exportación de producción

- Página principal con título y canonical correctos.
- Un único bloque JSON-LD de empresa local y teléfono inicial confirmado `+5492236672319`.
- Sin tarjetas ni precios del catálogo inicial en el HTML público de arranque.
- Privacidad con su propia URL canónica.
- Administración y vista previa con `noindex`.
- Sitemap XML válido y descarga MSI presente; EXE heredado ausente de la exportación.

## Casos de fallo del catálogo

Sobre la exportación de producción, con respuestas de prueba:

- Si falla la API: no muestra precios iniciales como si fueran actuales.
- Al reintentar: vuelve a mostrar los productos del catálogo recuperado.
- El carrito se conserva en el navegador durante ese fallo.
- Un catálogo publicado y vacío queda vacío; no se reemplaza por artículos de ejemplo.
- Sin errores de ejecución capturados en esos casos.

## Límites de la entrega

Las comprobaciones se hicieron con datos de prueba y lectura de información pública. No se desplegó la actualización, no se modificó la ficha de Google y no se emitieron facturas ni se registraron ventas reales. No hubo acceso a los informes privados de Google para verificar indexación, categoría principal o causas exactas de posicionamiento.
