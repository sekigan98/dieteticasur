export const REFERRAL_PERCENT=20;
export const TRIAL_DAYS=14;
export const GRACE_DAYS=7;
export const IMPULSO_PUBLIC_PRODUCTS=500;
const legacyImpulsoPublicProducts=300;
const impulsoFeatures=limit=>['2 sesiones a la vez','Toda la gestión de Esencial','Hasta 1.000 productos en tu panel',`Catálogo público de ${limit} productos`,'Mercado, Estudio y Pulso','Tus colores, letras e imagen de portada'];
export const plans=[
 {id:'esencial',sessions:1,name:'Esencial',priceCents:1299900,products:300,publicProducts:50,imageMB:25,themes:['mercado'],customDomain:false,customDesign:false,description:'Facturá y ordená tu negocio. Sumá una vidriera sencilla.',features:['1 sesión a la vez','Facturas A, B y C con ARCA','Stock, lotes y vencimientos','Ventas y comprobantes con tu logo','Hasta 300 productos en tu panel','Vidriera de 50 productos · Mercado']},
 {id:'impulso',sessions:2,name:'Impulso',priceCents:1999900,products:1000,publicProducts:IMPULSO_PUBLIC_PRODUCTS,imageMB:100,themes:['mercado','estudio','pulso'],customDomain:false,customDesign:true,description:'Una tienda con la identidad de tu marca.',features:impulsoFeatures(IMPULSO_PUBLIC_PRODUCTS)},
 {id:'expansion',sessions:3,name:'Expansión',priceCents:3499900,products:5000,publicProducts:3000,imageMB:300,themes:['mercado','estudio','pulso','norte','vitrina','brisa'],customDomain:true,customDesign:true,description:'Más catálogo y nuevas maneras de mostrarlo.',features:['3 sesiones a la vez','Toda la gestión de Impulso','Hasta 5.000 productos en tu panel','Catálogo público de 3.000 productos','Seis plantillas diferentes','Sección destacada en la portada','Tu propio dominio · compra aparte']}
];
export const planById=id=>plans.find(p=>p.id===id);
const legacyImpulso={...planById('impulso'),publicProducts:legacyImpulsoPublicProducts,features:impulsoFeatures(legacyImpulsoPublicProducts)};
export function planForAuthorization(id,impulsoPublicProducts) {
 return id==='impulso'&&impulsoPublicProducts!==IMPULSO_PUBLIC_PRODUCTS?legacyImpulso:planById(id);
}
export function addMonth(date){const d=new Date(date),day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+1);const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(day,last));return d.toISOString();}
