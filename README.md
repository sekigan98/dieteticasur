# Actualización actual

Leé [ACTUALIZACION_2_22_1.md](ACTUALIZACION_2_22_1.md) para aplicar la corrección de descarga y configuración de la ticketera sobre 2.21.1 o 2.22.0. Incluye el MSI compilado, inicio oculto, interfaz renovada y actualizaciones manuales. La firma sigue siendo opcional.

El ZIP contiene el instalador y sus metadatos para habilitar la descarga al desplegar. Configuración → Impresora de tickets y Gestión del local → Impresión automática reúnen descarga, vinculación y pruebas. Las PCs ya vinculadas conservan su conexión con el servidor. La compilación y revisión del MSI se describen en la guía; no se probó su instalación en Windows ni una impresión física desde este entorno.

## Dietética Sur 2.16.0 · Festividades y panel móvil

Se restauró la correspondencia entre los componentes de temporada y sus estilos: nieve cayendo en Navidad, estrellas pequeñas en Año Nuevo y adornos vectoriales proporcionados alrededor del logo original. Se mantienen Halloween, Pascuas, Primavera y Fechas patrias. La vista previa de festividades vuelve a mostrar los efectos dentro de su tarjeta. El interruptor de efectos estacionales es independiente de las transiciones al recorrer la tienda; la preferencia del dispositivo de reducir movimiento sigue teniendo prioridad.

**Tienda y entregas** agrupa los ajustes en secciones desplegables: Festividades y logo; Contacto, horarios y redes; Pedidos, pagos y entregas; Vista previa de la tienda; e Impresora de tickets. Cerrar una sección conserva los valores ingresados. La vista completa de la tienda se carga al abrir su sección.

En móvil se mejoraron las tarjetas de productos, los indicadores, las acciones y el espacio para formularios. La barra inferior ofrece Productos, Pedidos, Ventas, Stock y Tienda; Categorías y las demás herramientas siguen en el selector superior. Los campos de lectora quedan plegados inicialmente en móvil y se pueden abrir cuando se necesiten; en escritorio comienzan abiertos. Los desplegables conservan el código escrito al cerrar y abrir.

No hay cambios en los datos, las dependencias ni las variables de entorno. El parche parte del ZIP 2.15.0 adjunto y conserva la lógica de pedidos, ticketera, códigos, stock, finanzas y ARCA. Incluye archivos nuevos: no alcanza con reemplazar solo las hojas de estilo.

Verificación: 144 pruebas existentes aprobadas y compilación de producción correcta. Navegador Chrome con datos ficticios: seis temas y apagado, partículas en movimiento, logo, interruptores, guardado desde el panel, conservación de campos, y secciones del panel en vistas de 320, 390 y 768 px, además de escritorio. No hubo desborde horizontal en las secciones revisadas; se inspeccionaron formularios de productos y ventas. No se probaron teléfonos físicos ni Safari/iOS, ni se cambió el sitio de producción.

# Actualización 2.12.0 · Configuración de ARCA desde el panel

En **Administración → Facturación ARCA → Configuración de ARCA** se guardan CUIT, punto de venta, razón social, domicilio, Ingresos Brutos e inicio de actividades. El certificado y la clave se cargan como archivos; no se requiere convertirlos manualmente a Base64 ni agregar las variables fiscales en Netlify.

El panel también puede generar una solicitud de certificado (CSR), conservando la clave privada cifrada. Presentá la solicitud en ARCA, autorizá el servicio y cargá el certificado obtenido. Pruebas y producción tienen perfiles separados. Primero guardá, después probá la conexión y finalmente habilitá la emisión. Producción exige confirmación explícita de facturas reales.

Las credenciales se cifran en el servidor y no se devuelven en las respuestas del panel. Se utiliza la protección privada del acceso ya existente. Conservá `ADMIN_SESSION_SECRET` (o la clave opcional específica que hayas configurado): cambiarla sin migrar la configuración impide abrir las credenciales guardadas.

Consultá [ARCA_SETUP.md](ARCA_SETUP.md) para el flujo completo. Las mejoras anteriores de lotes y facturación automática se mantienen debajo.

---

# Actualización 2.11.2 · Lotes y Factura C

La entrega incorpora campos privados personalizables, lotes con cantidad y vencimiento, sección de vencimientos, avisos y consumo del lote que vence primero. Después de guardar una venta individual aparece el cartel **¿Desea facturar esta venta?**, con **Sí** y **No**. Sí solicita directamente a ARCA la Factura C como consumidor final; No cierra el cartel y conserva la venta registrada. Solo se piden datos del receptor cuando su identificación es obligatoria, o cuando elegís ingresarlos antes de emitir. La conexión fiscal usa WSAA/WSFEv1 y conserva numeración, autorizaciones y reintentos en un registro privado separado.

**Antes de activar ARCA, leé [ARCA_SETUP.md](ARCA_SETUP.md).** La emisión viene deshabilitada y requiere credenciales y punto de venta propios. Esta entrega se verificó con pruebas controladas, sin conexión a la cuenta fiscal real. Los comprobantes comerciales anteriores siguen siendo no fiscales; las nuevas facturas solo se generan después de recibir autorización de ARCA. No incluye notas de crédito.

El historial de mejoras anteriores sigue debajo.

---

# Dietética Sur 2.10.0

Para actualizar la versión anterior, usar la vista diaria o vaciar la gestión, empezá por [LEEME_ACTUALIZACION.md](LEEME_ACTUALIZACION.md).

Tienda con catálogo editable, precios por peso/unidad, carrito, cálculo validado en el servidor y mensaje de pedido que **el cliente envía** al WhatsApp de Dietética Sur. Incluye sitio público y panel privado `/admin/`.

## Producto pesable con importe manual y firma (2.10.0)

En **Ventas y gastos → Registrar venta → Con productos**, **Agregar Producto pesable** permite ingresar un concepto y el importe final exacto. El nombre inicial es “Producto pesable” y puede cambiarse, por ejemplo, por “Cobro de fiado”. Presioná **Sumar a la venta** y luego elegí el medio de pago y guardá. Puede usarse solo o junto a productos del catálogo: $5.000 de productos más $23 manuales da $5.023 exactos.

Esta línea solo existe en la gestión privada. No se agrega al catálogo público, no tiene gramos ni unidades editables y no descuenta stock ni integra el ranking de productos. Sí suma al total cobrado y a las comisiones que correspondan al medio de pago, y aparece por concepto e importe en el comprobante, CSV y respaldo. Se puede editar el nombre y el precio en la fila antes de guardar. El importe debe estar entre $0,01 y $1.000.000, con hasta dos decimales.

No se aceptan conceptos o importes vacíos, espacios solos, valores negativos ni cero. Una carga manual pendiente debe sumarse o cancelarse antes de guardar. Al corregir una venta se conserva el historial. En una venta mixta, anular o restaurar ajusta solo el stock de los productos reales.

Para un fiado **todavía no registrado**, cargá el importe cobrado con un concepto claro. Si el ingreso ya figura en la gestión, revisá el registro original para no duplicarlo. Esta opción no incorpora una cuenta corriente ni un registro de deudas pendientes.

El pie público muestra **Diseño y desarrollo por Tomás Romeo** y el nombre enlaza a https://www.linkedin.com/in/tomasromeo/ en otra pestaña. La firma se adapta a escritorio y móvil y no se incorpora al comprobante del negocio.

Parche de archivos nuevos y modificados sobre **2.9.1**. No hay variables, dependencias ni migraciones nuevas. Debe desplegarse la web junto con sus funciones en el mismo Netlify. Una versión anterior no entiende las líneas manuales nuevas: antes de volver atrás, conservá un respaldo y verificá compatibilidad.

Validación: 90 pruebas automatizadas y compilación de producción aprobadas. Los siete casos nuevos cubren precisión, validación, edición, conciliación de cobros, ranking, respaldo, CSV, PDF, sesiones, aislamiento del catálogo público y stock al editar/anular/restaurar ventas mixtas. Se revisaron componentes reales con datos ficticios en Chrome de escritorio y en vistas móviles de 390 px: ingreso y edición de importes con miles/decimales, guardado, bloqueos, cancelación, comprobante y firma. No se probaron teléfonos físicos ni Safari/iOS ni se desplegó sobre el dominio real.

## Edición de cantidades al registrar ventas (2.9.1)

En **Ventas y gastos → Registrar venta → Con productos**, los campos de gramos y unidades pueden quedar vacíos mientras se editan. Se puede borrar el 100 o el 1 y escribir directamente la cantidad deseada. Los valores iniciales siguen siendo los de la presentación.

El campo es obligatorio: no se puede guardar una cantidad vacía, cero, negativa, decimal ni fuera de los límites existentes. La validación se aplica tanto a **Guardar movimiento** como a **Guardar y ver comprobante**. El subtotal y el total se actualizan al ingresar una cantidad válida. Mientras el campo está vacío o es inválido, el cálculo conserva la última cantidad válida y el formulario impide guardar.

El parche contiene solo archivos modificados sobre **2.9.0**. No necesita variables, dependencias ni migraciones. Se probó el componente real en formularios de prueba con datos ficticios, en Chrome de escritorio y en una vista móvil de 390 px: borrar, reemplazar por 200 g o 2 unidades, guardar valores válidos, bloquear vacíos/cero/decimales y sincronizar al agregar otra unidad del producto. La vista móvil no tuvo desborde horizontal. No se probaron teléfonos físicos ni Safari/iOS.

## Ficha ampliada del producto (2.9.0)

Al tocar la foto, el nombre o **Ver detalle** en una tarjeta, se abre una ficha dentro de la tienda. Muestra la descripción cargada desde el administrador, una foto grande, miniaturas, variantes, precio, cantidad y el botón para agregar al pedido. Al abrir desde la foto se conservan la presentación, cantidad y foto elegidas en la tarjeta. Cambiar la variante actualiza sus fotos, precio y disponibilidad.

La foto ampliada usa la imagen optimizada completa existente; las miniaturas siguen livianas. Las descripciones se muestran como texto, conservando saltos de línea y emojis; si están vacías, se omite ese bloque. No hace falta volver a cargar los productos.

Se cierra con la X, **Seguir viendo productos**, Escape o un clic en el fondo. El carrito y la búsqueda se conservan. Incluye navegación por teclado, retorno del foco al control de apertura y diseño en una columna en móvil. Los controles de cantidad, variantes y miniaturas de la tarjeta siguen funcionando sin abrir la ficha.

Esta entrega contiene solo archivos nuevos y modificados respecto de **2.8.1**. No necesita variables, dependencias ni migraciones nuevas. Se verificó la ficha en Chrome de escritorio y en una vista móvil de 390 px con datos ficticios, incluidos galería, variantes, 400 g, stock compartido, mensajes de error, teclado, cierre y persistencia del carrito tras recargar. `npm test`: 83 pruebas aprobadas. `npm run build`: compilación de producción aprobada. No se probó en teléfonos físicos ni Safari/iOS.

## Ambientaciones mejoradas (2.8.1)

Navidad muestra copos vectoriales cayendo, de distintos tamaños y velocidades, con gorrito y ramitas de pino en los bordes del logo. Año Nuevo usa estrellitas doradas muy pequeñas, de aproximadamente 2 a 4 px, con brillo gradual. Halloween, Pascuas, Primavera y Fechas patrias tienen adornos propios y partículas discretas.

El panel ahora incluye una vista previa animada de una mini tienda. La animación queda dentro de esa tarjeta; al guardar se aplica a la tienda pública. **Activar animaciones suaves** debe estar marcado para ver nieve, destellos o partículas. Desmarcarlo deja solo la marca decorada. Reducir movimiento en el dispositivo oculta las partículas. La densidad baja en móvil y los efectos no interceptan clics.

Parche de archivos modificados sobre 2.8. No requiere nuevas variables ni cambios de datos. Ver LEEME_ACTUALIZACION.md.

## Stock, galerías y festividades (2.8)

Esta entrega permite stock opcional por producto, compartido entre variantes o separado. Los huevos se pueden contar por unidad individual: cada variante indica cuántas unidades consume. Las ventas confirmadas con detalle descuentan existencias; abrir WhatsApp, importar Excel o vaciar registros no cambia el stock físico. Al corregir una venta se aplica la diferencia; al anular se devuelve lo que había descontado y restaurar vuelve a descontarlo si alcanza. Activá el control e ingresá el stock real actual; no se descuenta retroactivamente el historial anterior.

Los productos y cada variante admiten hasta ocho fotos optimizadas. La primera es portada; las variantes sin fotos propias usan las del producto. En la tienda se puede recorrer la galería y cambia al elegir otra presentación. Una variante puede heredar el precio base sin cargar uno propio. Si coincide con el base, el selector muestra solo su nombre; si difiere, su precio puede mostrarse u ocultarse en el selector. El importe efectivo siempre sigue visible en la tarjeta y el carrito.

En **Tienda y entregas → Festividades en la tienda** se elige Navidad, Año Nuevo, Halloween, Pascuas, Primavera, Fechas patrias o Sin decoración. Incluye accesorio sobre el logo original y detalles ligeros, con animación opcional y respeto de reducir movimiento. La selección es manual y permanece hasta cambiarla; no modifica el logo del comprobante.

Consultá **LEEME_ACTUALIZACION.md** para configurar conversiones, galerías, alcances de los respaldos y aplicar el parche de archivos modificados sobre 2.7.

## Instalar y probar

Requiere Node.js 22.13 o superior.

```bash
npm ci
```

Copiá `.env.example` como `.env.local`. Reemplazá ambos valores: `ADMIN_PASSWORD` debe tener al menos 16 caracteres y `ADMIN_SESSION_SECRET` al menos 32. Para generar un secreto aleatorio:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

```bash
npm run dev
```

Abrí `http://localhost:3000` y el panel en `http://localhost:3000/admin/`. El comando inicia tanto Next.js como la API. Guarda datos de prueba en `.local-data/`; no los sube a producción. No hay contraseña predeterminada.

`npm run dev:next` solo inicia Next.js, sin la API; usá `npm run dev` para probar la tienda completa.

## Publicar en el Netlify actual

1. Subí **todo el contenido de esta carpeta** al repositorio conectado a Netlify, incluyendo `netlify/`, `lib/`, `data/`, `scripts/` y `netlify.toml`.
2. En las variables de entorno del proyecto de Netlify creá `ADMIN_PASSWORD` y `ADMIN_SESSION_SECRET` con valores propios. Asegurate de incluir el ámbito **Functions**. No uses el prefijo `NEXT_PUBLIC_` ni subas las claves al repositorio.
3. Ejecutá un nuevo deploy. La configuración usa `npm run build`, salida `out` y funciones en `netlify/functions`.
4. Abrí `/admin/`, ingresá con la contraseña que configuraste y revisá la primera carga.
5. Confirmá las presentaciones pendientes, elegí modalidades de entrega, activá **Habilitar catálogo y pedidos**, marcá la confirmación de revisión y guardá.
6. En la tienda, verificá un pedido y abrí WhatsApp para revisar el texto. No hace falta enviarlo para probar.

**No arrastres solamente la carpeta `out` al hosting.** El cálculo seguro, el acceso privado y las fotos necesitan que Netlify despliegue las funciones. El ZIP es código fuente completo; no modifica por sí solo la web publicada.

El catálogo y las imágenes usan Netlify Blobs, almacenamiento persistente vinculado al sitio, con lecturas consistentes y control de escrituras simultáneas. No requiere configurar Render, Supabase ni un servidor adicional. El consumo depende del plan y los límites de la cuenta Netlify; no se promete uso ilimitado ni gratuidad permanente. Al redeplegar **el mismo proyecto**, los productos guardados se conservan. Al crear un proyecto distinto, los datos deben migrarse.

## Primera carga desde la lista real

Se precargaron **296 filas con precio** desde `Lista de Precios Dietetica Sur.pdf`, de 15 páginas. No son precios inventados. El catálogo se entrega sin publicar, para revisión.

- 288 productos quedan disponibles en el borrador.
- 8 quedan ocultos por presentación ambigua: sal ahumada de 450 g, gelatina bovina, eritritol, stevia en polvo, chips de chocolate, Choco Mapsa, Chocolate Águila y cacao amargo. Editalos y habilitalos cuando confirmen si se venden por peso, frasco o paquete y a qué cantidad corresponde el precio.
- Se omitieron 25 filas sin stock, sin precio o duplicadas. Su lectura original está en `data/revision-importacion.json` y se muestra en el aviso de primera carga del panel.
- Se interpretó `1/4` como 250 g y `1/2` como 500 g, según confirmación del propietario.
- `Dátil relleno Mini Deli` usa el primer precio, $1.600 por unidad. La anotación `2x$3500` del PDF es inconsistente con ese precio; la promoción no se aplica automáticamente.
- Las variantes agrupadas en una misma línea del PDF mantienen un producto. Se pueden separar desde el panel; mientras tanto el cliente puede indicar la variedad en las notas.

Los valores de la web se calculan por la **base de cada producto**, no aplicando 100 g a toda la lista. Ejemplos: almendra $3.800/100 g → 400 g = $15.200; granola $3.000/250 g → 400 g = $4.800; anís $1.600/25 g → 50 g = $3.200. Cada línea se redondea al centavo y el total suma esos subtotales.

El mínimo e incremento inicial de productos a granel es 50 g, configurable por producto. Para permitir cualquier gramo, establecé mínimo 1 e incremento 1. Los envasados se venden por unidad. El tope técnico por línea es 10 kg o 100 unidades; se puede consultar un pedido mayor por WhatsApp.

## Operar el panel

### Productos

El buscador se combina con un selector de categoría y también encuentra nombres de variantes. Un producto puede pertenecer a varias categorías. La pestaña Categorías permite crearlas, renombrarlas y quitarlas. Los resultados se ordenan por categoría principal y nombre.

Crear, editar, ocultar, destacar o eliminar. El precio se carga en pesos argentinos, por ejemplo `3.800` o `3.800,50`. Para venta por peso se indica a cuántos gramos corresponde ese precio. Para paquetes elegí **Por unidad / paquete** y escribí el tamaño en el nombre.

Las ediciones permanecen como borrador en la pantalla hasta **Guardar cambios**. Hay un aviso si se intenta salir con cambios sin guardar. Un borrador guardado no permite pedidos mientras la publicación esté desactivada. Si otra persona guardó el catálogo mientras lo editabas, se rechaza la escritura para no perder su trabajo: exportá tu borrador y recargá.

### Variantes y ajustes de precio

Un producto puede tener hasta 30 presentaciones o sabores, con precio propio o compartido con el base. Cada variante define venta por unidad/peso, base de gramos, mínimo, incremento y disponibilidad. El cliente las elige desde la misma tarjeta; el carrito y la API identifican cada renglón por producto y variante. Los nombres completos llegan a WhatsApp y al comprobante. Las ventas conservan una copia histórica y el ranking distingue variantes.

El botón % de un producto o Ajustar precios del filtro abre una vista previa por porcentaje o importe fijo. Incluye precios base y variantes, también ocultas; primero se aplica al borrador y después se guarda el catálogo. El editor permite cambiar un precio manualmente. Consultá los ejemplos y límites de LEEME_ACTUALIZACION.md.

### Fotos

En **Editar producto → Fotos del producto** o dentro de cada variante, usá **Agregar fotos** para elegir uno o varios JPG, PNG o WebP de hasta 12 MB por archivo. Cada galería admite hasta ocho fotos; podés cambiar la portada o quitar fotos. El navegador ajusta la foto a un máximo de 1200 px y la guarda como WebP. La API recibe hasta 3 MB y vuelve a optimizar y validar el archivo: la foto almacenada no supera 1200 px por lado ni 600 KB. También genera una versión de hasta 480 px para las tarjetas del catálogo. Rechaza fotos animadas o imágenes de más de 40 megapíxeles. También se puede importar y optimizar una URL HTTPS si el servidor de origen permite la descarga desde el navegador. Las URLs externas directas deben importarse antes de guardar.

Las tarjetas contienen la foto completa dentro de su área, sin deformarla ni tapar el nombre, el precio o los controles. La corrección también funciona con fotos ya cargadas: no hace falta volver a subirlas. Las imágenes con márgenes blancos conservan esos márgenes.

Las fotos subidas se guardan en el mismo sitio y no necesitan servicios externos. Los productos sin foto usan ilustraciones identificadas como tales. No se inventaron fotografías de los productos. Quitar una referencia de foto no borra el archivo almacenado, para no romper respaldos o referencias anteriores.

### Importar PDF

1. Seleccioná un PDF con texto seleccionable, hasta 25 MB y 60 páginas.
2. Revisá la tabla: nombre, categoría, precio y base de gramos/unidad. Se muestra la lectura original y los avisos.
3. Corregí o desmarcá las filas que no correspondan.
4. Confirmá que revisaste los datos e incorporalos al borrador.
5. Guardá el catálogo para aplicar.

El PDF se procesa en el navegador; no se envía a un proveedor de IA. Reconoce el formato de la lista entregada y algunos formatos similares. No garantiza interpretar cualquier diseño de PDF; los escaneados necesitan OCR o carga manual. También se puede pegar texto.

El importador deduplica capas de color superpuestas de Canva para evitar repetir precios, y reconstruye palabras por posición. La lectura se contrastó contra los 296 productos extraídos de la lista real.

Al actualizar productos del mismo nombre y presentación se conserva su foto, descripción, disponibilidad e identificador; en productos sin variantes se actualiza el precio y se incorpora la categoría de la lista sin perder las etiquetas adicionales. Los productos con variantes se omiten para revisión manual: no se adivina a qué presentación corresponde una fila plana. Una presentación diferente se agrega como otro producto. Los artículos omitidos por `sin stock` no ocultan automáticamente un producto existente: revisá su disponibilidad. Las promociones por cantidad requieren configuración específica y no se interpretan como descuentos.

### Tienda y entregas

Se puede cambiar WhatsApp, dirección, nombre de feria, horarios (en un campo de varias líneas) y si se ofrece retiro en feria o Uber Envíos. Se precargó Feria de Acantilados; fecha y horario se coordinan por WhatsApp. Uber Envíos queda a cargo del cliente y fuera del total. La franja de servicios lo incluye y el carrito aclara: «A tu cargo. Coordinamos por WhatsApp antes de enviarlo.» No se solicita un viaje desde el sitio.

### Respaldos

El panel exporta productos y configuración a JSON. La restauración repone productos al borrador y conserva la configuración de contacto actual. **El JSON referencia las fotos, no incluye sus archivos**. Conservá el proyecto Netlify o migrá también el almacén de imágenes si cambiás de hosting.

## Vaciar el carrito

En **Mi pedido**, encima de los productos, aparece **Vaciar carrito** cuando hay artículos. Al tocarlo se pide confirmación: **Cancelar** mantiene el pedido y **Sí, vaciar carrito** quita todos los artículos. Los botones **Quitar** de cada renglón siguen disponibles.

Después de confirmar se actualizan el contador y el carrito guardado en el navegador. Al recargar sigue vacío. El panel permanece abierto y muestra **Explorar productos**. No se modifica el catálogo ni se borra ninguna venta o pedido ya enviado por WhatsApp. El nombre, las notas y la modalidad de entrega de esta sesión se mantienen para volver a armar el pedido. Durante la revisión para abrir WhatsApp, el botón se deshabilita.

## Qué sucede al pedir

1. El cliente elige cantidades, retiro o Uber Envíos, nombre y notas.
2. Toca **Continuar en WhatsApp**. La API vuelve a calcular cada subtotal con el catálogo vigente, ignorando cualquier precio o total enviado desde el navegador.
3. Si la validación es correcta, el mismo botón abre WhatsApp con productos, cantidades, importes, total, nombre, notas y modalidad de entrega ya escritos. No hay una pantalla intermedia de mensaje listo ni otro botón para abrir WhatsApp.
4. Si cambiaron precios o algún producto ya no está disponible, el cliente permanece en el carrito para actualizar y revisar. Si falla la conexión puede volver a intentar. Mientras se revisa se bloquean envíos duplicados; modificar el pedido o cerrar el carrito cancela la apertura pendiente.
5. El cliente revisa el mensaje y toca **Enviar dentro de WhatsApp**. Ese toque final lo realiza el cliente; la web no envía mensajes automáticamente.

La apertura usa la misma pestaña para evitar depender de ventanas emergentes después de la consulta al servidor. El dispositivo o navegador decide si abrir la app o WhatsApp Web. El carrito se conserva para poder volver a la tienda; no se vacía suponiendo que el pedido fue enviado. Una revisión sin respuesta se cancela a los 15 segundos y permite reintentar.

La web no sabe si el visitante envió el mensaje ni si el local aceptó el pedido. El flujo público de WhatsApp no registra una venta, no confirma stock, no descuenta existencias ni procesa pagos. Las ventas confirmadas se registran manualmente en el panel privado. Tampoco guarda el nombre o las notas del visitante del catálogo: los utiliza para armar el mensaje. El carrito se conserva en el navegador; no incluye esos datos personales.

## Facturación ARCA y planillas

La emisión fiscal mediante ARCA queda **pendiente para una etapa futura**, como se acordó. Esta entrega genera comprobantes comerciales no fiscales con logo y detalle, identificados como **NO VÁLIDO COMO FACTURA**, con logo transparente, para descargar, compartir o imprimir desde una venta individual. No emite comprobantes fiscales, CAE ni numeración fiscal y no solicita datos fiscales.

Ventas y gastos ahora se registran desde el panel privado, con importación de las dos plantillas XLSX, comisiones y resúmenes por día, mes o año. La vista diaria solo incluye movimientos con fecha exacta; los importes mensuales sin día se conservan en el mes. Consultá LEEME_ACTUALIZACION.md. Los archivos recibidos no se publican ni se incluyen en el repositorio. Los pedidos de WhatsApp todavía no registran ventas automáticamente: el equipo carga la venta confirmada. Se pueden registrar productos y cantidades por venta, conservar sus precios históricos y consultar el ranking por día, mes o año. Los totales sin artículos no se atribuyen a productos. La conexión entre pedidos y comprobantes fiscales queda para una futura integración ARCA.

### Medios de pago y comisiones

En **Ventas y gastos → Comisiones y presupuesto** podés agregar medios, cambiar sus nombres y porcentajes y desactivarlos. Los cobros de una venta se pueden repartir entre varios medios. Cada medio permite hasta cinco descuentos o impuestos; con más de uno podés elegir aplicarlos uno después del otro sobre el neto restante, o todos sobre el bruto.

| Medio inicial | Descuento |
| --- | --- |
| Efectivo | 0% |
| Transferencia | 0% |
| QR DNI | 0,06% |
| Débito | 0,06% |
| QR Posnet | 0,97% |
| Crédito (Payway) | 7,62% y luego 0,06% sobre el neto restante |

Son los valores indicados por el propietario para este proyecto, editables desde el panel. **0,06% no es 0,6%**: sobre $10.000 equivalen a $6 y $60, respectivamente. Para crédito, $10.000 brutos dejan $9.232,46 netos; la comisión total es $767,54. El cálculo se redondea al centavo al finalizar.

La configuración corresponde al **año seleccionado**. Los años nuevos usan los valores iniciales; revisalos al empezar otro año. Cada venta guarda las tasas, el nombre y la comisión utilizados. Cambiar una tasa o nombre no recalcula ventas anteriores. Si editás una venta manteniendo el mismo medio e importe, conserva su comisión original; al cambiar ese importe se usa la configuración vigente del medio, que debe estar activo.

Los medios se desactivan en lugar de borrarse para conservar su relación con las ventas. El QR genérico antiguo queda como **QR (histórico)**, inactivo: no se puede deducir si cada venta antigua fue DNI o Posnet. Efectivo y transferencia del Excel también se conserva como histórico. La actualización no modifica las comisiones registradas en esas ventas. Las tasas del Excel se usan para interpretar sus operaciones históricas y no reemplazan los medios vigentes.

El respaldo JSON incluye medios y descuentos. El comprobante del cliente muestra el nombre guardado y el bruto cobrado; no expone comisiones internas. Límite: 24 medios por año. Sin descuentos se considera 0%; un porcentaje vacío deja ese medio pendiente de configurar y bloquea su uso en ventas nuevas.

## Seguridad y verificación

- Claves solo en el servidor, sin acceso público por variables de frontend.
- Sesión firmada, cookie HttpOnly y SameSite Strict; Secure con HTTPS. Vence a las 8 horas. Cambiar el secreto invalida sesiones previas.
- Límite de intentos de acceso y cotizaciones; validación de origen y cuerpos de tamaño acotado.
- Validación de precios, cantidades, disponibilidad y versión del catálogo en el servidor.
- Control de escritura simultánea por versión y ETag.
- Solo JPG/PNG/WebP para cargas; SVG y HTML no se aceptan como fotos.

```bash
npm test
npm run build
```

Se verificaron cálculos, bases 25/100/250/500 g y unidades, formato monetario, importación, conservación de fotos, sesión, rechazo de origen externo, fuerza bruta, edición simultánea y precios obsoletos. Las 83 pruebas automatizadas incluyen el filtro diario, las confirmaciones de vaciado, el aislamiento entre años y catálogo/fotos, y la protección ante pestañas antiguas o fallos al vaciar. Los nuevos casos prueban productos por peso/unidad, cobros coincidentes, conservación de precios, respaldo del detalle, ranking, categorías, horarios y generación real de PDF. Los documentos de prueba se renderizaron para revisión visual y se validaron márgenes y contenido en 1 y 11 páginas. Las revisiones de navegador de versiones anteriores incluyeron 360, 390 y 768 px. En 2.4 se revisaron en Chrome a 390 px el pedido con dos variantes y los componentes aislados de categorías, precios, variantes, venta y comprobante, con datos ficticios y sin desborde horizontal. En 2.5 se reprodujo el desborde anterior con una imagen vertical y se verificó la contención de fotos verticales, horizontales y cuadradas en móvil (375 px útiles) y escritorio. Se revisó la creación de un medio con comisión de 1,25%, su guardado local y su cálculo en el formulario de venta, sin desborde horizontal. Los casos automatizados agregados comprueban porcentajes, crédito secuencial, métodos personalizados, historial, Excel, respaldo y migración de API. En 2.6 se revisó el botón único en escritorio y en una vista móvil de 390 px sin desborde horizontal. La prueba de apertura externa quedó limitada por la política del navegador de pruebas, que rechazó el protocolo de la app; no se verificó el chat final ni se envió un mensaje. En 2.7 se revisó en Chrome a 390 px el botón para vaciar, su confirmación, Cancelar, Quitar individual, el contador vacío y la persistencia tras recargar. No hubo desborde horizontal en la confirmación. En 2.8 se agregaron pruebas de stock, fallos y recuperación de escrituras, galerías, precios heredados y orden de ventas. Se revisaron los componentes reales con datos ficticios en móvil a 390 px: cambio de variante y foto, miniaturas, bloqueo por falta de stock, portada del editor, ajustes de existencias, festividades estáticas y orden de movimientos. La API comprueba persistencia y sesiones. No se certificaron teléfonos físicos ni el selector nativo para compartir. Se usaron datos ficticios; no se borraron datos reales. No se probaron teléfonos físicos ni Safari/iOS. La configuración de producción en la cuenta Netlify y su despliegue deben verificarse al instalar; no se hizo un deploy sobre el dominio real.

El chequeo adicional `npm run lint` todavía falla por incidencias ya presentes en 2.1: reglas sobre enlaces y efectos de React, una variable local llamada `module` y el archivo minificado de PDF.js. No se presenta como un chequeo aprobado.

Para contrastar una lista mediante PDF.js desde Node:

```bash
node scripts/check-pdf.mjs /ruta/a/Lista.pdf
```

## Referencias técnicas

- [Netlify Blobs](https://docs.netlify.com/build/data-and-storage/netlify-blobs/)
- [Netlify Functions](https://docs.netlify.com/build/functions/configuration/)
- [PDF.js](https://mozilla.github.io/pdf.js/)
