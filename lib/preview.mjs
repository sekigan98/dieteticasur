export const previewDevices={desktop:{width:1440,height:900,label:'Computadora'},mobile:{width:390,height:800,label:'Celular'}};
export function previewData(catalog){return{...catalog,products:catalog.products.filter(p=>p.active).map(({lots,customFields,barcode,expiresOn,...p})=>({...p,variants:p.variants?.map(({barcode,...v})=>v)}))};}
