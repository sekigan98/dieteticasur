# Dietética Sur 2.22.1 · Descarga y configuración de la ticketera

Corrección acumulativa para **2.21.1 o 2.22.0**. No requiere nuevas variables de entorno ni cambios en los datos.

## Qué estaba pasando

La versión 2.22.0 incluía el código del instalador nuevo, pero no el MSI compilado y su manifiesto marcaba `available: false`. Por eso la descarga quedó suspendida. Además, Configuración → Impresora de tickets mostraba únicamente las preferencias de impresión del navegador, mientras la vinculación de la aplicación estaba en Gestión del local.

Esta entrega incluye **el MSI compilado** y los metadatos de descarga completos. Tanto **Configuración → Impresora de tickets** como **Gestión del local → Impresión automática** muestran el mismo panel para descargar, vincular, elegir la PC y enviar una prueba. La alternativa del navegador queda en un desplegable aparte.

## Aplicar el ZIP

1. Reemplazar y agregar todos los archivos de este ZIP sobre 2.21.1 o 2.22.0. Incluir también la carpeta `.github` si usás los workflows de compilación.
2. Si venís de 2.21.1, eliminar los archivos anteriores indicados en `ARCHIVOS_ELIMINADOS_2_22_1.txt`. Si ya los eliminaste con 2.22.0, no hace falta repetirlo. El ZIP no puede borrar archivos del repositorio por sí solo.
3. Subir y desplegar los cambios. Deben publicarse juntos `public/downloads/Instalar-Dietetica-Sur-Ticketera.msi` y `public/downloads/sur-ticketera-windows.json`. El build de la web ya incluye estos archivos; **no es necesario compilar el MSI para usar esta entrega**.

## Instalar y activar

1. En la PC conectada a la impresora, descargar el MSI desde Configuración → Impresora de tickets. Si ya hay una ticketera de Sur ejecutándose, usar **icono junto al reloj → Salir** antes de instalar la actualización.
2. Ejecutar el MSI con el mismo usuario de Windows que utilizaba la versión anterior. Mantiene `%LOCALAPPDATA%\DieteticaSur\Ticketera`, `conexion.dat` y los marcadores que evitan repetir tickets. No es necesario desvincular previamente.
3. Abrir **Dietética Sur · Ticketera** desde el menú Inicio. Elegir la impresora y hacer una prueba de papel. En una PC nueva, generar el código en la web, elegir 58 u 80 mm e ingresarlo en la aplicación.
4. Elegir la PC vinculada en **PC para impresión automática** y activar **Imprimir al finalizar ventas y pedidos cobrados**. La web debe mostrar la PC conectada.
5. Dentro de la aplicación de Windows, activar **Iniciar con Windows** si se desea que arranque junto al reloj. Se conserva la preferencia de instalaciones anteriores.

La impresión de ventas sigue siendo automática. Las actualizaciones de la aplicación son manuales. La PC necesita estar encendida, con Internet, con el controlador de la impresora instalado y con la aplicación ejecutándose. Requiere .NET Framework 4.8 o 4.8.1.

## Compilación y comprobaciones

El MSI incluido se generó con **Mono y msitools/wixl en Linux**, a partir de la misma definición `desktop/ticketera/Package.wxs`. El script adapta la definición a wixl y completa las tablas que necesita Windows Installer. No incluye curl ni instaladores de runtimes. Instala únicamente el ejecutable de Sur, por usuario, con acceso directo de Inicio y conservación de la opción de inicio automático.

Se verificaron las propiedades y versión del MSI, versión de archivo de Windows del ejecutable, carpetas, acceso directo, condiciones de .NET, comandos y orden del inicio, reglas de retiro de archivos antiguos y conservación de datos privados. Se extrajo el MSI y se comprobó que el ejecutable embebido coincide byte por byte con la compilación. El manifiesto contiene el tamaño y SHA-256 del MSI entregado.

La aplicación y sus comprobaciones C# compilaron con Mono. Las pruebas de la web y la compilación de producción se ejecutan con el instalador incluido. La firma digital sigue siendo opcional y esta entrega **no está firmada**.

Se comprobó la descarga real desde el panel en el navegador y se compararon sus bytes con el tamaño y SHA-256 publicados. Se revisaron Configuración y Gestión en 320, 390 y 1440 px, sin desbordes horizontales ni errores de ejecución; cerrar y reabrir la sección conserva el código de vinculación. Se probó la cola con datos ficticios: vinculación, envío, recepción y confirmación. WinForms bajo Mono pasó las comprobaciones de inicio oculto, apertura manual y cierre a la bandeja.

**Límite de la verificación:** no se ejecutó la instalación en Windows, un análisis con Defender ni una impresión física desde este entorno. Esas pruebas no se sustituyen por revisar las tablas del MSI. No se garantiza la ausencia de avisos de Windows.

Para reproducir la compilación en Linux con Python 3, Mono y msitools/wixl instalados:

```sh
python3 scripts/build-ticketera-linux.py --publish
```

Genera el MSI, valida sus tablas y contenido, y actualiza los archivos de descarga. Deja un informe en `artifacts/ticketera/verification.json`. Sin `--publish` conserva el resultado solo en `artifacts/ticketera/`.

Se conserva la compilación alternativa en Windows mediante `desktop\ticketera\build.cmd` o **Actions → Compilar Ticketera Windows**. Para publicar una compilación futura de Windows, usar `node scripts/ticketera-release.mjs ruta.msi --reviewed` después de revisarla. Ningún workflow publica ni ejecuta actualizaciones en las PCs del local automáticamente.

Se mantienen los circuitos de ventas, descuentos, fiados, stock, facturación y la cola del servidor.
