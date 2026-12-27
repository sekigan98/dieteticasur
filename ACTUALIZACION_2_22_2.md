# Dietética Sur 2.22.2 · Final de instalación y acceso del escritorio

Aplicar sobre **2.22.1**. Incluye el MSI ya compilado y los archivos nuevos y modificados. No requiere nuevas variables ni cambios en los datos.

## Cambios

- El instalador crea **Dietética Sur · Ticketera** en el escritorio del usuario, con el logo de Sur, además del acceso del menú Inicio. Ambos accesos abren la ventana de la aplicación.
- Al terminar correctamente una instalación interactiva aparece **La ticketera está lista**. **Abrir ticketera al finalizar** viene marcado. Al pulsar **Finalizar**, se cierra el instalador y se abre la ticketera. Se puede desmarcar para abrirla más tarde.
- La apertura usa el evento nativo de Windows Installer 5 `MsiLaunchApp`, sin ejecutables auxiliares ni acciones externas de descarga. Si Windows tiene archivos pendientes de reemplazar tras un reinicio, se pospone la apertura hasta reiniciar y abrir desde el acceso.
- Desinstalar o cancelar no abre la aplicación. Una instalación silenciosa tampoco abre la ventana ni muestra esa pantalla final.
- La opción **Iniciar con Windows** conserva su preferencia anterior y sigue arrancando junto al reloj, en segundo plano. La apertura al finalizar el instalador es independiente de esa opción.
- Los accesos directos se eliminan al desinstalar. Se mantienen la carpeta de vinculación cifrada y los marcadores contra tickets duplicados.

## Actualizar

1. Aplicar este ZIP sobre 2.22.1 y desplegarlo. Publicar juntos el MSI y `public/downloads/sur-ticketera-windows.json`.
2. En la PC del local, si la ticketera está abierta, usar **icono junto al reloj → Salir** antes de instalar la actualización.
3. Ejecutar el MSI nuevo con el mismo usuario de Windows. En la pantalla final, dejar marcada la apertura y pulsar **Finalizar**.
4. Se conservan la vinculación, la impresora elegida y las preferencias. El acceso del escritorio permite volver a abrirla cuando haga falta.

## Verificación

Se compiló la aplicación y se empaquetó el MSI con Mono y msitools. Se revisaron las tablas reales del instalador: dos accesos normales con icono, pantalla final solo tras éxito, selección inicial de apertura, orden de cierre y lanzamiento, ausencia de apertura en la secuencia silenciosa y exclusión de desinstalación. El ejecutable extraído coincide con el compilado y el manifiesto contiene el SHA-256 y tamaño del MSI entregado.

La interfaz incluye los diálogos estándar de error, cancelación y archivos en uso, además del final correcto. Si algo falla, el instalador no muestra la confirmación de éxito ni abre la aplicación. Los mensajes de archivos en uso permiten cerrar la versión anterior antes de continuar.

El generador conserva literalmente las comillas del comando de apertura dentro de las tablas MSI. También se actualiza la comprobación de Windows para revisar la pantalla final y los accesos.

**No se ejecutó la interfaz nueva del MSI en Windows desde este entorno.** La validación de sus tablas no sustituye esa prueba. El instalador sigue sin firma digital; no se garantiza la ausencia de avisos de Windows. La impresión y el servidor conservan su funcionamiento anterior.

Se mantienen los dos métodos de compilación: `desktop\ticketera\build.cmd` en Windows o `python3 scripts/build-ticketera-linux.py --publish` con Mono y msitools en Linux. Las actualizaciones de las PCs siguen siendo manuales.
