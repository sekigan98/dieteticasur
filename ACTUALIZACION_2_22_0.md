# Dietética Sur 2.22.0 · Ticketera de Windows

Aplicar sobre **2.21.1**. Este ZIP contiene archivos nuevos y modificados; no incluye un MSI listo para instalar. No requiere variables de entorno nuevas ni cambios en los datos del negocio.

## Qué cambia

- Interfaz de la ticketera como la revisión de Deltha 1.48.0, con los colores y textos de Sur: conexión, impresora, prueba, vinculación y preferencias. Ventana redimensionable, botones agrupados y contenido desplazable.
- Si está activado **Iniciar con Windows**, arranca junto al reloj sin mostrar la ventana, incluso sin vincular. Abrirla manualmente vuelve a mostrar la instancia existente. Cerrar o minimizar conserva la impresión en segundo plano; **Salir**, desde el reloj, la detiene.
- La actualización conserva la opción de inicio que ya tenía el usuario. En una instalación nueva se elige desde la aplicación.
- Las actualizaciones se anuncian y se instalan manualmente desde el panel. No se descargan ni ejecutan instaladores automáticamente. El chequeo en segundo plano tampoco abre el navegador.
- Instalador MSI por usuario y HTTPS nativo de .NET Framework, sin el transporte externo ni la descarga automática de runtimes del instalador anterior. Requiere Windows actualizado y .NET Framework 4.8 o 4.8.1.
- Se corrige la prueba local que todavía decía Deltha: ahora imprime **DIETÉTICA SUR**.

La aplicación mantiene `%LOCALAPPDATA%\DieteticaSur\Ticketera`, la conexión cifrada `conexion.dat`, las colas y los marcadores que evitan repetir tickets. La instalación debe hacerse con el mismo usuario de Windows para conservar esa vinculación. Mantiene los anchos de 58/80 mm y los modos Windows/ESC-POS.

## Aplicar los archivos

1. Extraer este ZIP sobre la versión 2.21.1.
2. Eliminar las rutas de **ARCHIVOS_ELIMINADOS_2_22_0.txt**. Incluye el instalador EXE anterior, sus fuentes y la carpeta `desktop/ticketera/vendor/`. El ZIP no puede borrar archivos del repositorio por sí solo.
3. Subir los archivos nuevos y modificados junto con esas eliminaciones. La versión instalada en las PCs conserva su conexión con el servidor.

El enlace EXE anterior redirige al panel. El manifiesto legado queda en versión `0.0.0`, de modo que las versiones antiguas dejan de recibir instaladores automáticos. Hasta publicar el MSI, la web muestra «La nueva versión para Windows está en preparación». Las PCs ya vinculadas pueden seguir imprimiendo con la aplicación instalada.

## Compilar el instalador sin publicarlo

1. Subir también `.github/workflows/ticketera-build.yml`. En GitHub abrir **Actions → Compilar Ticketera Windows → Run workflow**. Para que aparezca, el workflow debe estar en la rama predeterminada. Elegir la rama con estos cambios.
2. Descargar el artifact **Dietetica-Sur-Ticketera-Windows-CANDIDATO**. Contiene el MSI y el ejecutable compilados en Windows; el workflow ejecuta las comprobaciones de la aplicación y de la estructura del MSI.
3. Antes de instalar sobre la versión anterior, salir de la ticketera desde el icono junto al reloj. Instalar el MSI con el mismo usuario, abrir desde Inicio y comprobar la vinculación y una impresión de prueba. Verificar el reinicio con «Iniciar con Windows» activado y desactivado.

También se puede compilar localmente en Windows con el entorno del workflow: .NET Framework 4.8, SDK/runtimes de .NET 6 y 8, y WiX 4.0.6:

```powershell
dotnet tool install --global wix --version 4.0.6
desktop\ticketera\build.cmd
```

Genera `artifacts/ticketera/Instalar-Dietetica-Sur-Ticketera.msi`. **La firma es opcional**: el flujo habitual produce archivos sin firma. Si más adelante se dispone de un certificado de firma ya instalado, `SUR_SIGN_THUMBPRINT` activa la firma del ejecutable y del MSI mediante SignTool.

## Habilitar la descarga del panel

Después de revisar el instalador en Windows, comprobarlo con Defender y probar la impresora, ejecutar desde Windows, en la raíz del repositorio:

```powershell
node scripts/ticketera-release.mjs "C:\ruta\Instalar-Dietetica-Sur-Ticketera.msi" --reviewed
```

Este comando verifica las propiedades del MSI, la versión y la firma si existe; copia el instalador a `public/downloads/` y calcula su hash/tamaño. Luego subir juntos:

- `public/downloads/Instalar-Dietetica-Sur-Ticketera.msi`
- `public/downloads/sur-ticketera-windows.json`

El botón de descarga aparece al publicar ambos. `--reviewed` declara que se hizo la revisión; no analiza el archivo con antivirus. Un MSI o una firma no garantizan que desaparezcan las advertencias de Windows. No hace falta comprar un certificado para usar este flujo manual.

## Validación de esta entrega

- 338 pruebas de Node aprobadas; compilación de producción correcta.
- Lint: 0 errores, 103 advertencias existentes.
- Aplicación C# y comprobaciones compiladas con Mono. Se ejecutaron las reglas de impresión, transporte, rutas, metadatos de actualización e identidad de Sur.
- WinForms bajo Mono: inicio oculto sin mostrar la ventana, activación manual de la instancia y cierre que conserva la bandeja. Se revisó una captura de la interfaz. Esto no reemplaza una prueba en Windows.
- Navegador con datos de prueba: panel sin desborde horizontal a 320, 390 y 1440 px; PC ya vinculada, envío de prueba y generación de código; descarga habilitada solo con metadatos de publicación completos. Sin errores de ejecución en las vistas comprobadas.
- El MSI no se compiló ni ejecutó en Windows durante esta entrega. El workflow deja ese paso reproducible. Tampoco se realizó escaneo con Defender ni impresión física. La descarga nueva queda deshabilitada hasta publicar el MSI revisado.

No se modifican los circuitos de ventas, descuentos, fiados, vuelto, stock ni emisión fiscal.
