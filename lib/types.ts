export type Product = { id: string; name: string; category: string; description: string; priceCents: number; basis: 'weight' | 'unit'; baseGrams: number; min: number; step: number; active: boolean; featured: boolean; image: string };
export type Settings = { whatsapp: string; address: string; fair: string; fairEnabled: boolean; uberEnabled: boolean; hours: string };
export type Catalog = { products: Product[]; settings: Settings; version: string; updatedAt: string | null; published: boolean };
export type CartItem = { id: string; quantity: number };
export type QuoteLine = { id: string; name: string; quantity: number; quantityText: string; totalCents: number };
export type Quote = { lines: QuoteLine[]; totalCents: number; customer: string; fulfillment: string; notes: string; catalogVersion: string };
