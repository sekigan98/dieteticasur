import { defaultSettings } from '../catalog.mjs';
import { getStore } from '@netlify/blobs';
import seed from '../../data/catalog-seed.json' with { type: 'json' };
export const emptyCatalog = () => structuredClone(seed);
export function stores() { return { finance: getStore({name:'sur-finance-v1', consistency:'strong'}), catalog: getStore({name:'sur-catalog-v1', consistency:'strong'}), security: getStore({name:'sur-security-v1', consistency:'strong'}), images: getStore({name:'sur-images-v1', consistency:'strong'}) }; }
export async function readCatalog(store) { const catalog=(await store.get('catalog', {type:'json'})) || emptyCatalog();const settings={...defaultSettings,...catalog.settings};if(settings.hours==='Consultá nuestros horarios por WhatsApp.')settings.hours=defaultSettings.hours;return {...catalog,settings}; }
