import type {SaleItem} from './finance-types';
import type {Catalog} from './types';
import type {FinanceEntry} from './finance-types';
export class ApiError extends Error { constructor(message:string,public code?:string,public details?:{productId?:string;productName?:string;field?:string;previousUnit?:string;items?:SaleItem[];totalCents?:number;currentCatalog?:Catalog;currentEntry?:FinanceEntry},public status?:number){super(message);this.name='ApiError';} }
export async function api(path: string, options: RequestInit = {}) {
  const response = await fetch(`/api/${path}`, { ...options, headers: { 'Content-Type': 'application/json', ...options.headers }, cache: 'no-store' });
  let data;
  try { data = await response.json(); } catch { throw new ApiError('El servicio no confirmó su respuesta. Conservá el progreso y reintentá.', 'API_UNAVAILABLE',undefined,response.ok?503:response.status); }
  if (!response.ok) throw new ApiError(data.error || 'No se pudo completar la operación.',data.code,data.details,response.status);
  return data;
}
export function downloadFile(name: string, content: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
