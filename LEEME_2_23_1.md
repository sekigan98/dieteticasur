# Dietética Sur 2.23.1 — Panel sin Google y difusión

Actualización sobre la versión 2.23.0 del repositorio `sekigan98/dieteticasur`, commit `5c47772`.

## Aplicar

1. Copiá los archivos del ZIP a la raíz de tu proyecto, respetando las carpetas y reemplazando los existentes. Incluí los nuevos archivos y `.gitignore`.
2. Eliminá del repositorio los archivos indicados en `docs/ARCHIVOS_A_ELIMINAR_2_23_1.txt`. El ZIP no puede borrar automáticamente archivos que ya estén en GitHub.
3. Confirmá la actualización en GitHub y esperá que Netlify finalice el despliegue. No hay variables de entorno nuevas.
4. Cerrá y volvé a abrir el panel instalado para cargar la actualización.

## Cambios

- Retira el apartado Google y difusión del menú en computadora y celular, sus textos, su componente y su hoja de estilos.
- Retira el recordatorio sobre la ficha de Google dentro de Configuración.
- Conserva los estilos de la acción Limpiar filtros, trasladándolos a la hoja de estilos del panel.
- Actualiza la versión del caché de recursos públicos a 2.23.1.

La guía de Google queda como documentación aparte. Las mejoras de la tienda y del SEO público de la versión 2.23.0 siguen aplicadas.

## Limpieza de archivos

Se retiran los dos archivos de la sección eliminada. También se completa la limpieza del EXE antiguo de la ticketera, que todavía estaba en el repositorio y ya figuraba para eliminar en la actualización anterior. La descarga vigente continúa siendo el MSI de Windows 2.22.2.

## Validación

Compilación y comprobación de TypeScript correctas. Suite de 343 pruebas aprobadas. ESLint: 0 errores y 102 advertencias del repositorio. Se revisan la navegación móvil y de computadora, los filtros y el acceso a Registrar venta en un entorno local aislado. Esta entrega prepara los archivos; su publicación se realiza al subirlos al repositorio y desplegar.
