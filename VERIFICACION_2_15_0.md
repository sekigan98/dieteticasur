# Verificación de Dietética Sur 2.15.0

Revisión local del 10/12/2026, sobre la entrega completa 2.14.0.

- 144 pruebas automatizadas aprobadas, sin fallos. Incluyen ventas, finanzas, comisiones, lotes, variantes, medios de pago, configuración fiscal y pedidos.
- Pedidos: privacidad, repetición de solicitudes, confirmaciones simultáneas, rechazo, precios modificados y recuperación tras un corte entre el registro de la venta y la confirmación del pedido. Sin doble venta ni doble descuento de stock en esas pruebas.
- Códigos con ceros iniciales, duplicados, privacidad de campos de gestión, fecha general y errores de unidad con identificación del producto.
- Compilación de producción y TypeScript aprobados. Análisis estático sin errores; quedan 70 advertencias de estilo, tipado gradual y recomendaciones del compilador React, incluidas las del código anterior. No equivalen a fallos de ejecución, pero siguen siendo deuda de mantenimiento.
- 153 comprobaciones de interfaz sin desbordes ni excepciones, en 320, 390, 768, 1440 y 844 px en horizontal. Incluyen edición, variantes, lotes, precios, stock, categorías, pedidos, configuración, ARCA, ventas, comprobantes y vistas reales de 390/1440 px.
- Recorrido adicional con la interfaz pública y el backend real en memoria: pedido guardado antes de WhatsApp, vuelta sin duplicados y confirmación privada con un único descuento. Impresión aislada de prueba en 58 mm y movimiento reducido sin animaciones ni desbordes.

No se enviaron mensajes a WhatsApp ni se emitieron facturas reales. No se verificó una ticketera física; debe probarse con su controlador en Windows. No se reemplazaron datos del sitio publicado. Las funciones de facturación individual conservan sus límites documentados, incluidas las notas de crédito no implementadas.
