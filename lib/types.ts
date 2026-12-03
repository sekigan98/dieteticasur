export type StockInfo={key:string;productId:string;variantId:string;unit:string;available:number;factor:number};
export type ProductVariant={images?:string[];image?:string;showPrice?:boolean;stockQuantity?:number;stockUnits?:number;priceInput?:string;id:string;name:string;inheritPrice:boolean;priceCents:number;basis:'weight'|'unit';baseGrams:number;min:number;step:number;active:boolean};
export type Product = { images?:string[];stockMode?:'off'|'shared'|'separate';stockQuantity?:number;stockUnits?:number;stockUnit?:'g'|'unit';stock?:StockInfo|null; id: string; name: string; category: string; categories?:string[]; variants?:ProductVariant[]; variantId?:string; variantName?:string; productName?:string; description: string; priceCents: number; basis: 'weight' | 'unit'; baseGrams: number; min: number; step: number; active: boolean; featured: boolean; image: string };
export type Settings = { festivity?:{theme:string;animations:boolean}; whatsapp: string; address: string; fair: string; fairEnabled: boolean; uberEnabled: boolean; hours: string };
export type Catalog = { stockVersion?:string; products: Product[]; categories?:string[]; settings: Settings; version: string; updatedAt: string | null; published: boolean };
export type CartItem = { id: string; variantId?:string; quantity: number };
export type QuoteLine = { id: string; name: string; quantity: number; quantityText: string; totalCents: number };
export type Quote = { lines: QuoteLine[]; totalCents: number; customer: string; fulfillment: string; notes: string; catalogVersion: string };
