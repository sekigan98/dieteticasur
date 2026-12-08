import {validateInventory} from './inventory.mjs';
import {validateImages} from './product-media.mjs';
import {validateStock,checkStock} from './stock.mjs';
import {validateFestivity} from './festivities.mjs';
import { normalizeProductCategories,validateVariants,resolveProduct,optionKey } from './product-options.mjs';
export const categories = ['Frutos secos', 'Cereales y granolas', 'Semillas y legumbres', 'Especias', 'Dulces y chocolates', 'Almacén natural'];
export const defaultSettings = {
  whatsapp: '5492233124708', address: 'Talcahuano 1046, Mar del Plata',
  festivity:{theme:'off',animations:true},
  fair: 'Feria de Acantilados', fairEnabled: true, uberEnabled: true,
  hours: 'Lunes a viernes: 10:00 a 13:30 y 16:00 a 19:00.\nSábados: 10:00 a 14:00.\nDomingos: cerrado.',
};
// Ejemplos visuales, nunca se publican ni se aceptan como pedidos reales.
export const demoProducts = [
  { id: 'demo-almendras', name: 'Almendras naturales', category: categories[0], description: 'Un clásico para tus colaciones y recetas.', priceCents: 180000, basis: 'weight', baseGrams: 100, min: 50, step: 50, active: true, featured: true },
  { id: 'demo-nueces', name: 'Nueces mariposa', category: categories[0], description: 'Para sumar a ensaladas, bowls y algo dulce.', priceCents: 160000, basis: 'weight', baseGrams: 100, min: 50, step: 50, active: true, featured: false },
  { id: 'demo-granola', name: 'Granola con frutos secos', category: categories[1], description: 'La compañera de tus desayunos.', priceCents: 85000, basis: 'weight', baseGrams: 100, min: 50, step: 50, active: true, featured: true },
  { id: 'demo-mani', name: 'Maní con chocolate', category: categories[4], description: 'Ese gustito que siempre viene bien.', priceCents: 110000, basis: 'weight', baseGrams: 100, min: 50, step: 50, active: true, featured: true },
  { id: 'demo-chia', name: 'Semillas de chía', category: categories[2], description: 'Pequeñas semillas, muchas posibilidades.', priceCents: 70000, basis: 'weight', baseGrams: 100, min: 50, step: 50, active: true, featured: false },
  { id: 'demo-yerba', name: 'Yerba mate · paquete 500 g', category: categories[5], description: 'Elegí tus favoritos para el día a día.', priceCents: 450000, basis: 'unit', baseGrams: 100, min: 1, step: 1, active: true, featured: false },
];
export const money = cents => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: Number(cents) % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(Number(cents) / 100);
export const normalizeName = value => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
export function toCents(value) {
  const raw = String(value).trim().replace(/\$/g, '').replace(/\s/g, '');
  // Formato argentino: 1.250,50. Un punto con tres dígitos se considera miles.
  const clean = raw.includes(',') ? raw.replace(/\./g, '').replace(',', '.') : (/^\d{1,3}(\.\d{3})+$/.test(raw) ? raw.replace(/\./g, '') : raw);
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) throw new Error('Precio inválido. Usá, por ejemplo, 1.250,50.');
  const cents = Math.round(Number(clean) * 100);
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > 100000000) throw new Error('El precio debe ser mayor a cero y menor o igual a $1.000.000.');
  return cents;
}
export function validQuantity(product, quantity) {
  return Number.isSafeInteger(quantity) && quantity >= product.min && quantity <= (product.basis === 'weight' ? 10000 : 100) && (quantity - product.min) % product.step === 0;
}
export function lineTotal(product, quantity) {
  if (!validQuantity(product, quantity)) throw new Error(`Cantidad inválida para ${product.name}.`);
  return product.basis === 'weight' ? Math.round(product.priceCents * quantity / product.baseGrams) : product.priceCents * quantity;
}
export function quantityLabel(product, quantity) { return product.basis === 'weight' ? `${quantity} g` : `${quantity} ${quantity === 1 ? 'unidad' : 'unidades'}`; }
export function validateProducts(input) {
  if (!Array.isArray(input) || input.length > 1500) throw new Error('El catálogo admite hasta 1500 productos.');
  const ids = new Set();
  return input.map(p => {
    if (!p || typeof p !== 'object') throw new Error('Producto inválido.');
    const id = String(p.id || '');
    const name = String(p.name || '').trim();
    const category = String(p.category || '').trim();
    const basis = p.basis;
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id) || ids.has(id)) throw new Error('Hay identificadores inválidos o repetidos.');
    ids.add(id);
    if (!name || name.length > 120 || !category || category.length > 60) throw new Error('Revisá el nombre y la categoría de cada producto.');
    if (!['weight', 'unit'].includes(basis)) throw new Error('Elegí venta por peso o por unidad.');
    const priceCents = Number(p.priceCents), baseGrams = Number(p.baseGrams), min = Number(p.min), step = Number(p.step);
    if (!Number.isSafeInteger(priceCents) || priceCents <= 0 || priceCents > 100000000) throw new Error(`Precio inválido: ${name}.`);
    if (!Number.isSafeInteger(min) || !Number.isSafeInteger(step) || min < 1 || step < 1 || min > (basis === 'weight' ? 10000 : 100) || step > (basis === 'weight' ? 1000 : 100)) throw new Error(`Revisá mínimo e incremento: ${name}.`);
    if (basis === 'weight' && (!Number.isSafeInteger(baseGrams) || baseGrams < 1 || baseGrams > 10000)) throw new Error(`Base de precio inválida: ${name}.`);
    const images=validateImages(p.image,p.images),image=images[0]||'',stock=validateStock(p);
    const selectedCategories=normalizeProductCategories(p),variants=validateVariants(p.variants);
    return { id, image, images,...stock, ...validateInventory({...p,...stock,variants}), name, category:selectedCategories[0], categories:selectedCategories,variants, description: String(p.description || '').slice(0, 240), basis, priceCents, baseGrams: basis === 'unit' ? 100 : baseGrams, min, step, active: p.active !== false, featured: p.featured === true };
  });
}
export function validateSettings(input) {
  if (!input || typeof input !== 'object') throw new Error('Configuración inválida.');
  const s = { ...defaultSettings, ...input };
  if (!/^\d{10,15}$/.test(s.whatsapp) || !String(s.address).trim() || !String(s.fair).trim()) throw new Error('Revisá WhatsApp, dirección y feria.');
  const expiryWarningDays=s.expiryWarningDays??30;if(!Number.isInteger(expiryWarningDays)||expiryWarningDays<1||expiryWarningDays>365)throw new Error('El aviso de vencimientos debe estar entre 1 y 365 días.');
  return { expiryWarningDays,festivity:validateFestivity(s.festivity),whatsapp: s.whatsapp, address: String(s.address).trim().slice(0, 200), fair: String(s.fair).trim().slice(0, 100), hours: String(s.hours).slice(0, 300), fairEnabled: s.fairEnabled === true, uberEnabled: s.uberEnabled === true };
}
export function buildQuote(catalog, body) {
  if (!Array.isArray(body.items) || !body.items.length || body.items.length > 80) throw new Error('El pedido debe tener entre 1 y 80 productos.');
  const seen = new Set();
  const lines = body.items.map(item => {
    const key=optionKey(item.id,item.variantId);
    if (seen.has(key)) throw new Error('El pedido tiene productos repetidos.');
    seen.add(key);
    const product = resolveProduct(catalog.products.find(p => p.id === item.id && p.active),item.variantId);
    if (!product) throw new Error('Un producto ya no está disponible. Actualizá el catálogo.');
    return { id: product.id, variantId:product.variantId, variantName:product.variantName, name: product.name, quantity: item.quantity, quantityText: quantityLabel(product, item.quantity), priceCents: product.priceCents, baseGrams: product.baseGrams, basis: product.basis, totalCents: lineTotal(product, item.quantity) };
  });
  checkStock(body.items,catalog.products);
  const mode = body.fulfillment;
  if (!['local', 'fair', 'uber'].includes(mode) || (mode === 'fair' && !catalog.settings.fairEnabled) || (mode === 'uber' && !catalog.settings.uberEnabled)) throw new Error('Elegí una modalidad de entrega disponible.');
  const customer = String(body.customer || '').trim();
  if (customer.length < 2 || customer.length > 80) throw new Error('Ingresá tu nombre (entre 2 y 80 caracteres).');
  return { lines, totalCents: lines.reduce((sum, line) => sum + line.totalCents, 0), customer, fulfillment: mode, notes: String(body.notes || '').trim().slice(0, 500), catalogVersion: catalog.version };
}
export function buildMessage(quote, settings, reference = '') {
  const delivery = quote.fulfillment === 'local' ? `Retiro en el local: ${settings.address}` : quote.fulfillment === 'fair' ? `Retiro en ${settings.fair}. Fecha y horario a coordinar.` : `Envío por Uber Envíos a mi cargo. Coordinamos por WhatsApp antes de enviarlo. El envío no está incluido en el total.`;
  return [`¡Hola, Dietética Sur! Soy ${quote.customer}. Quiero hacer este pedido${reference ? ` (${reference})` : ''}:`, '', ...quote.lines.map(line => `• ${line.name} — ${line.quantityText}: ${money(line.totalCents)}`), '', `Total de productos: ${money(quote.totalCents)}`, delivery, ...(quote.notes ? [`Notas: ${quote.notes}`] : []), '', 'Quedo a la espera de que me confirmen disponibilidad y entrega.'].join('\n');
}
