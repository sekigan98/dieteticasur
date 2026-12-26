import {mirrorStocks} from '../stock.mjs';
import { catalogCategories,productCategories } from '../product-options.mjs';
import { defaultSettings } from '../catalog.mjs';
import { getStore } from '@netlify/blobs';
import seed from '../../data/catalog-seed.json' with { type: 'json' };
export const emptyCatalog = () => structuredClone(seed);
export function stores() { return { fiscal:getStore({name:'sur-fiscal-v1',consistency:'strong'}),finance: getStore({name:'sur-finance-v1', consistency:'strong'}), catalog: getStore({name:'sur-catalog-v1', consistency:'strong'}), security: getStore({name:'sur-security-v1', consistency:'strong'}), images: getStore({name:'sur-images-v1', consistency:'strong'}) }; }
export async function readCatalog(store) { return catalogView((await store.get('catalog', {type:'json'})) || emptyCatalog()); }
export function catalogView(catalog) {const settings={...defaultSettings,...catalog.settings};if(settings.hours==='Consultá nuestros horarios por WhatsApp.')settings.hours=defaultSettings.hours;const products=mirrorStocks(catalog.products||[],catalog.stockPools,catalog.stockReservations).map(p=>({...p,categories:productCategories(p),variants:p.variants||[]}));const {purchaseCosts,stockPools,stockReservations,inventoryPending,fiscalPending,fiscalSettingsLock,coupons,...publicCatalog}=catalog;return {...publicCatalog,discountCodesEnabled:coupons?.enabled===true,stockVersion:catalog.stockVersion||'initial',products,categories:catalogCategories({...catalog,products}),settings}; }
