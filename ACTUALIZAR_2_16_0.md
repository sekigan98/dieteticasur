# Dietética Sur 2.16.0 · Festividades corregidas y panel móvil

## Aplicar sobre el ZIP 2.15.0 enviado

1. Copiá el contenido de `dietetica-sur/` sobre la raíz del proyecto existente, respetando carpetas y reemplazando los archivos coincidentes. Incluí `components/SettingsGroup.tsx`, que es nuevo. **No borres el resto del proyecto.** El ZIP es un parche, no un proyecto completo.
2. Subí los archivos al mismo repositorio de GitHub y desplegá en el mismo sitio de Netlify, con los comandos y rutas que ya utilizás. No hay dependencias ni variables nuevas.
3. Conservá las variables de acceso y la configuración fiscal que ya tenés. Esta actualización no cambia los registros ni la protección de las credenciales de ARCA.
4. Cuando termine el despliegue, recargá completamente la tienda y `/admin/`. Evitá seguir usando una pestaña del administrador con el código anterior.

`ARCHIVOS_2_16_0.json`, fuera de la carpeta del proyecto, enumera los archivos y sus hashes de referencia. El parche se calculó sobre el ZIP adjunto `dieteticasur-main (2).zip`, versión 2.15.0; no corresponde aplicarlo directamente sobre una entrega más antigua.

## Qué se corrigió

Los componentes de festividades habían quedado en una versión anterior a sus estilos. Las partículas no tenían las clases que reciben la animación y el gorrito usaba otra escala. Se restauraron los componentes compatibles con el diseño existente, sin reemplazar el archivo del logo.

- Navidad: copos vectoriales que caen suavemente, gorrito pequeño y ramitas de pino en los bordes.
- Año Nuevo: estrellas doradas de aproximadamente 2 a 4 px y pequeños destellos sobre la marca.
- Halloween, Pascuas, Primavera y Fechas patrias: adornos propios y partículas discretas.
- Sin decoración: logo habitual y sin partículas.

Los efectos no interceptan los botones. En móvil baja la cantidad visible de partículas. Si el dispositivo solicita reducir movimiento, los efectos se ocultan. El logo de los comprobantes conserva su archivo habitual.

## Dónde activar los efectos

Entrá a **Tienda y entregas → Festividades y logo**. Elegí la decoración y marcá **Activar animaciones suaves**. Revisá la tarjeta de vista previa y guardá el catálogo. Si está publicado, conservá la confirmación de revisión habitual.

El interruptor estacional controla nieve, estrellas y partículas. El de **Vista previa de la tienda → Animaciones suaves al recorrer la tienda** controla las transiciones del catálogo; ya no apaga los efectos estacionales. Apagar las partículas conserva el adorno del logo.

## Cambios en el administrador móvil

- Configuración organizada en secciones desplegables. Al cerrarlas se conservan los cambios ingresados; para publicarlos, seguí usando Guardar catálogo.
- Vista completa de la tienda cargada cuando abrís su sección, para evitar tenerla abierta innecesariamente en el celular.
- Barra inferior con Productos, Pedidos, Ventas, Stock y Tienda. Categorías, Vencimientos, ARCA e Importar PDF continúan en el selector superior.
- Indicadores y tarjetas con mejor distribución; acciones, campos y ventanas de edición adaptados al ancho disponible.
- Lectura de códigos plegada inicialmente en móvil para acercar la búsqueda de productos. En escritorio comienza abierta. Podés abrirla y cerrarla sin perder el código escrito.
- La barra de guardado permanece por encima de los accesos rápidos y los formularios abiertos ocupan el alto disponible.

La lógica de ventas, precios, comisiones, pedidos, códigos, ticketera, stock y facturación no se cambia.

## Verificación

144 pruebas existentes aprobadas y compilación de producción correcta. Se verificó en Chrome con datos ficticios: temas, apagado, partículas realmente animadas, proporción del adorno del logo, interruptores independientes, guardado en el panel, persistencia al recargar y conservación de campos al plegar secciones. Se revisaron vistas de 320, 390 y 768 px y escritorio, sin desborde horizontal en las secciones examinadas, incluidos formularios de productos y ventas.

No se probaron teléfonos físicos ni Safari/iOS. No se hicieron pedidos ni ventas sobre datos reales, no se emitieron comprobantes fiscales reales y no se desplegó sobre el dominio público. Las rutas, credenciales y datos ficticios de prueba están excluidos de la entrega.
