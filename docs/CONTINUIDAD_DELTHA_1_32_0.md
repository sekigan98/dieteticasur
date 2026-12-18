# Deltha 1.32.0 · Operación de Servicios (04C)

Base verificada **1.31.0 — Avisos de atención (04B3)**, que incorpora 04A, 04B y 04B2. Se cotejaron las 48 entradas del ZIP anterior con los archivos de la base. SHA-256 del ZIP base: `254eeb2f7b0523f685a1acd4618114d11e1f263c2e2ac81d2ece6946910f0e55`. El manifiesto enumera los archivos entregados, su origen y sus sumas SHA-256. **Archivos a eliminar: ninguno.**

## Qué se puede probar

| Área | Comportamiento |
| --- | --- |
| Agenda y trabajos | **Cerrar atención** desde Agenda o **Cerrar trabajo** desde Consultas. El titular puede revisar extras, repuestos, consumo y cobros antes de confirmar. Los cierres sin cargo quedan en el historial. Una consulta puede originar varios trabajos y citas sin compartir sus cierres ni presupuestos. |
| Cobros y facturación | Los pagos combinados se registran en la venta o mediante recibos parciales en Cuentas por cobrar. Una falla fiscal conserva la venta y el saldo. Los cierres que generan ventas permiten abrir Facturación → Pruebas de ARCA. |
| Presupuestos | Los trabajos siguen usando Presupuestos. Para modificar condiciones acordadas se pide el motivo y se conserva la versión anterior. Cuando el cliente tiene cuenta vinculada, decide desde su cuenta. El titular puede registrar la aprobación expresa de un cliente presencial. |
| Clientes | Ficha del negocio, visitas, cancelaciones, ausencias, última visita, saldo, promedio y monto efectivamente cobrado. Filtros por visitas, monto y fecha. Se reutiliza el directorio de facturación con identificación fiscal opcional. |
| Equipo | Se reutilizan integrantes, servicios y horarios de Agenda. El titular puede habilitar la vista individual de un profesional vinculado. La comisión por profesional prevalece sobre la del servicio. Se distingue devengada, pagada y corregida. |
| Insumos y finanzas | Existencias de consumibles por ml, g o unidades, y herramientas por unidades. Compras, ajustes, mínimos, mantenimiento y recetas con consumo real al cerrar. La reventa conserva el stock del catálogo. En Finanzas se pueden clasificar gastos fijos y variables. |
| Datos | Plantillas de clientes y servicios, importación CSV o primera hoja de XLSX, vista previa, revisión de coincidencias y errores por fila. Se importan fichas privadas mediante confirmación. Exportaciones del titular y extensión del respaldo JSON. |
| Inicio | Accesos rápidos, agenda, ocupación, cobros, saldos, clientes y movimiento de consultas. Indicadores ocultables por cuenta en el navegador. |

## Efectos de un cierre

1. La vista previa calcula importes, disponibilidad y consumo con datos del negocio. La confirmación vuelve a calcularlos y comprueba la revisión del registro y la vista previa. Si cambiaron las existencias o las condiciones, muestra el motivo y pide revisar.
2. El cierre guarda una sola vez la venta, el stock de reventa, los consumos, los recibos, el importe devengado al profesional y el estado de la atención. El bloqueo es por negocio y las restricciones de PostgreSQL impiden vincular dos ventas al mismo cierre. El reintento con el mismo identificador devuelve el resultado registrado.
3. Los cobros completos usan la venta pagada. En un cobro parcial se abre una cuenta por el total y se crean recibos por los medios realmente recibidos. El saldo enseña lo pendiente. En una consulta preliminar o reunión gratuita se puede cerrar sin cargo ni consumo, y los turnos se conservan como realizados.
4. Los trabajos con presupuesto usan los importes y la identidad fiscal de la versión aceptada al cerrar. Si la revisión se comparte y queda sin conformidad se bloquea el cierre económico hasta resolverla con una propuesta aceptada. Los productos físicos actuales deben seguir disponibles. El acuerdo de un turno se toma de su confirmación. Los extras requieren conformidad registrada. Para una venta con recibos o comisiones pagadas se conservan las protecciones existentes y se requiere resolver esos registros antes de anularla. Una corrección de ventas conserva los insumos que se usaron físicamente.
5. La comisión de equipo usa un monto fijo o un porcentaje del importe bruto de las líneas de servicio, prorrateados en centavos. Se devenga al realizar el trabajo. El botón de pago registra un movimiento de caja con referencia. La corrección conserva la trazabilidad y, con la caja cerrada, genera el movimiento compensatorio.

## Cómo se calculan los indicadores

| Indicador | Definición |
| --- | --- |
| Cobrado del cliente | Ventas pagadas y recibos vigentes de sus cuentas. Promedio = cobrado / cantidad de operaciones con al menos un cobro vigente. Visitas = turnos y reuniones realizados según Agenda. |
| Cobrado hoy | Ventas de cierre pagadas hoy más recibos vigentes de esos cierres cobrados hoy, incluso por atenciones anteriores. El saldo suma cuentas activas de cierres con importe pendiente. |
| Ocupación | Minutos de agenda ocupados sobre minutos configurados en el día local. Cruza el horario del negocio con los horarios de profesionales habilitados y aplica excepciones. Incluye ausencias donde el turno ocupó tiempo. Si no se puede determinar la capacidad, muestra un guion. La métrica cuenta minutos de atención, con independencia del aforo de las salas. |
| Consultas y conversión | Proporción de consultas ingresadas en los últimos 30 días que tienen al menos una venta vigente en su cierre, sus turnos vinculados o sus trabajos dependientes. El indicador de presupuestos usa versiones compartidas en esos 30 días y cuenta cuántas fueron aceptadas. La respuesta media usa consultas de ese período que tuvieron una primera respuesta o pedido de información del negocio. |
| Costos y margen | Insumos a partir del último costo unitario registrado, más costo de reventa y costo directo adicional configurado. Margen de contribución = venta sin IVA menos costos directos y comisión devengada. Se omite si falta algún costo necesario o la condición fiscal. El margen mide la prestación registrada aunque su saldo siga abierto. Gastos fijos, impuestos y ganancia neta se manejan por separado. |

## Contratos y datos

| Ruta | Acción y alcance |
| --- | --- |
| `GET /api/services/operations/summary` | Indicadores y accesos del negocio. |
| `GET /api/services/operations/closure` | Usa `id` y el tipo de atención `booking` o `case`. Devuelve condiciones acordadas, cliente, receta y cobros, o el resultado del cierre existente. |
| `POST /api/services/operations/preview` y `POST …/close` | Calcula la vista previa con `revision`. La confirmación requiere `token`, `requestId` y `confirm: true`. Un cambio concurrente devuelve conflicto. |
| `GET /api/services/operations/clients`, `GET/POST …/client` | Búsqueda paginada, detalle, alta, actualización, archivo o restauración. Los datos opcionales con coincidencias deben revisarse. |
| `POST /api/services/operations/contact-link` y `POST …/claim` | El titular genera un enlace de un solo uso, de 30 minutos. La cuenta cliente verifica su correo y confirma. Una ficha ya vinculada a otra identidad requiere revisión. |
| `GET /api/services/operations/supplies`, `PUT …/supply`, `POST …/supply-movement`, `GET/PUT …/recipe` | Existencias y ficha, movimientos y configuración de recetas. Compras y ajustes usan `requestId`. Para archivar un insumo se comprueban sus recetas. |
| `GET/PUT /api/services/operations/team`, `POST …/commission`, `GET …/own-agenda` | Reglas y comisiones para el titular. La agenda individual se limita al integrante activo habilitado, sus citas y sus importes. |
| `GET /api/services/operations/template`, `POST …/import`, `GET …/export` | Vista previa y confirmación explícita mediante `token`, `requestId` y `confirmPrivacy`. Los CSV pueden incluir clientes, servicios, productos, turnos, consultas, presupuestos u operaciones, con el alcance de negocio autorizado. |
| `POST /api/services/cases` | La clave opcional `parentCaseId` abre un trabajo del mismo cliente a partir de una consulta. El detalle del titular permite navegar entre ambos. |
| `POST /api/commercial/quotes` y `POST …/state` | Para revisar un acuerdo, `amendmentReason` registra la justificación y la versión nueva exige su propia aceptación. La aceptación manual requiere `confirmCustomerApproval`. |
| `/agenda-profesional` y `/vincular-cliente` | Accesos privados de equipo y de cliente. El valor de vínculo viaja en el fragmento de la URL y se valida al confirmar con sesión verificada. |

Las acciones del panel operativo requieren titular verificado y el establecimiento de la sesión. Altas y cierres comprueban el acceso vigente. Las dos excepciones de acceso son la propia agenda de un profesional verificado y la confirmación de vínculo por un cliente verificado. El respaldo JSON del negocio incluye los historiales disponibles para el titular. Para restaurar la instancia se usa una copia de PostgreSQL.

El esquema agrega `parent_case_id` en `deltha_service_cases` y crea `deltha_service_supplies`, `deltha_service_recipes`, `deltha_service_closures`, `deltha_service_supply_movements`, `deltha_service_team_rules`, `deltha_service_team_commissions`, `deltha_service_team_actions`, `deltha_service_contact_links` y `deltha_service_import_runs`. Los vínculos principales usan claves externas del mismo negocio. Los importes, las alícuotas, el consumo y las comisiones quedan preservados en cada cierre. Se reutilizan las tablas de ventas, caja, recibos, clientes, catálogo, comprobantes fiscales, auditoría y avisos. El respaldo JSON guarda los datos operativos y excluye los tokens de vinculación.

## Migración, configuración y reversión

1. En una instancia **de ensayo**, conservá el código 1.31.0 y una copia verificable de su base. Aplicá el ZIP sobre esa versión manteniendo las rutas. Si tu repositorio ya es la carpeta Deltha, copiá el contenido de la carpeta `deltha/` a la raíz. Revisá `MANIFIESTO_CAMBIOS.json` antes de reemplazar los archivos.
2. Usá el `DATABASE_URL` de la instancia aislada con el comando `npm run db:migrate`. El esquema agrega datos y restricciones de forma acumulativa. El código de 1.31.0 y la copia de su base sirven para recuperar el estado previo. Podés usar `pg_dump --format=custom` y `pg_restore` con conexiones a las bases de ensayo. Resguardá la copia porque contiene datos del negocio.
3. La única variable nueva es opcional. En el servicio web del entorno de ensayo, agregá `DELTHA_SERVICE_OPERATIONS_PREVIEW=true` y reiniciá. El valor predeterminado es `false`. La etapa requiere `DELTHA_SERVICES_PREVIEW=true`. Para el recorrido completo conserva activas las opciones de ensayo de Agenda y Consultas de 04B/04B2. Se mantienen los permisos y capacidades concedidos a cada establecimiento. No hay nuevas variables obligatorias, tareas programadas ni servicios a contratar.
4. Para pausar el nuevo panel, cambiá `DELTHA_SERVICE_OPERATIONS_PREVIEW` a `false` y reiniciá. Conservá las tablas y las copias. Para recuperar un entorno de ensayo, restaurá el código y la copia 1.31.0 en una instancia separada y verificá sus citas, consultas, presupuestos y caja. Los cierres posteriores al punto de restauración requieren conciliación antes de trasladar datos. Elegí la versión de código y base como conjunto al ensayar un retorno completo.

## Facturación y fuentes

El facturador existente aplica los conceptos de productos, servicios y operación mixta según los conceptos de la venta. Los conceptos de servicio y mixtos envían el período y el vencimiento. Se conserva el vencimiento del saldo en Cuentas por cobrar. Si la emisión de prueba ocurre después de esa fecha, el vencimiento enviado a ARCA se ajusta a la fecha del comprobante. WSFEv1 recibe totales fiscales agrupados. El PDF puede mostrar cada concepto del cierre.

- [ARCA · WS de factura electrónica](https://www.arca.gob.ar/ws/documentacion/ws-factura-electronica.asp)
- [ARCA · Manual WSFEv1 v4.8, conceptos y reglas 10030–10036 y 10049](https://www.arca.gob.ar/ws/documentacion/manuales/manual-desarrollador-ARCA-COMPG.pdf)
- [ARCA · Homologación externa](https://www.arca.gob.ar/ws/documentacion/homologacion-externa.asp)

## Pruebas

<!-- RESULTADOS_VERIFICADOS -->
| Entorno | Resultado comprobado |
| --- | --- |
| Suite del proyecto | 578 pruebas aprobadas y 0 fallas. Incluye 11 regresiones nuevas y la suite anterior de ventas, facturación, caja, precios, inventario, gastronomía, autenticación y planes. |
| PostgreSQL 17.12 local | Las 11 pruebas nuevas aprobadas. El esquema se aplicó dos veces a un conjunto ficticio 1.31.0 con tres negocios, tres citas, una consulta, una nota privada y un presupuesto aceptado. Se compararon una copia previa y una copia posterior con cierres, ventas, consumos, comisiones y recibos. |
| Chromium local | 24 comprobaciones y 28 capturas. Recorrido con clientes, cierre en Agenda, cobro combinado, consulta sin cargo e insumos en 390×844 y 1440×900, en ambos temas. Inicio y ficha de cliente verificados también en 360×800 oscuro y 768×1024 claro. |
| Herramientas | Chequeo de tipos, linter y compilación de Next.js aprobados. Las dependencias coinciden con 1.31.0. |
<!-- FIN_RESULTADOS_VERIFICADOS -->

Desde la raíz del proyecto.

```sh
npm run check
npm run lint
npm test
node --test tests/service-work.test.mjs
NEXT_TELEMETRY_DISABLED=1 npm run build
```

Las pruebas nativas aceptan `DELTHA_WORK_TEST_DATABASE` para una base local vacía llamada `deltha_work_test` y un usuario `deltha_work`. Los ensayos usaron datos y certificados generados para las pruebas. ARCA se simuló, incluyendo una autorización con respuesta perdida, su recuperación y una nota de crédito. Se empleó el flujo de homologación del código sin conexión oficial. Las capturas usan establecimientos ficticios.

## Pendientes y continuidad

- **Bloqueo para emitir con 04C en producción.** Validar un punto autorizado y ejecutar el circuito con ARCA Homologación externa. La emisión de estos cierres está limitada a Pruebas. La facturación previa de ventas comunes conserva su flujo.
- Verificar en el entorno destinado a lanzamiento los casos reales de duración, comisión y contabilización antes de autorizar los nuevos servicios para clientes. Los planes y precios actuales siguen vigentes. Las métricas diarias se calcularon con datos locales de ensayo; la aceptación fiscal y la impresión física quedan pendientes.
- El alcance comercial de Servicios se decide en 04E. La integración de WhatsApp automático corresponde a 04D. La continuidad puede reutilizar los estados y el centro de avisos de 04B3, las relaciones entre consulta, trabajo, turno y venta, y la auditoría por negocio. La etapa 04D queda pendiente por instrucción del usuario.
