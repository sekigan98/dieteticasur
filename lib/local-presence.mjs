import {defaultSettings} from './catalog.mjs';
import {socialProfiles} from './socials.mjs';

export const shopIdentity = Object.freeze({
  name: 'Dietética Sur',
  url: 'https://dieteticasur.com.ar',
  city: 'Mar del Plata',
  region: 'Buenos Aires',
});

export const homeTitle = 'Dietética Sur en Mar del Plata | Productos naturales';
export const homeDescription = 'Frutos secos, semillas, legumbres y granolas en Mar del Plata. Pedí por gramos o por unidad y retiralo en Talcahuano 1046. Coordinamos por WhatsApp.';

export function publicContact(settings = {}) {
  const address = String(settings.address || defaultSettings.address).trim();
  const rawPhone = String(settings.whatsapp ?? defaultSettings.whatsapp).trim();
  const whatsapp = /^\d{8,15}$/.test(rawPhone) ? rawPhone : '';
  return {
    name: shopIdentity.name,
    address,
    whatsapp,
    telephone: whatsapp ? `+${whatsapp}` : '',
    hours: String(settings.hours ?? defaultSettings.hours).trim(),
    website: `${shopIdentity.url}/`,
  };
}

export function localMapUrl(settings) {
  const {address} = publicContact(settings);
  const query = /mar del plata/i.test(address) ? address : `${address}, ${shopIdentity.city}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function profileDescription(settings) {
  const {address} = publicContact(settings);
  const location = /mar del plata/i.test(address) ? address : `${address}, ${shopIdentity.city}`;
  return `Somos Dietética Sur, tu dietética de barrio en ${location}. Encontrás frutos secos, semillas, legumbres, granolas, harinas y condimentos, por peso o por unidad según el producto. Podés armar tu pedido en nuestra web y coordinarlo por WhatsApp. Consultanos por disponibilidad y opciones de entrega.`;
}

// The same public settings drive both the visible contact details and this data.
// Free-form hours, product prices and customer reviews are deliberately omitted.
export function localBusinessData(settings) {
  const contact = publicContact(settings);
  const street = contact.address.replace(/,?\s*Mar del Plata\s*$/i, '').trim();
  return {
    '@context': 'https://schema.org',
    '@type': 'GroceryStore',
    '@id': `${shopIdentity.url}/#negocio`,
    name: shopIdentity.name,
    url: contact.website,
    description: 'Dietética en Mar del Plata con productos naturales por peso y por unidad.',
    image: `${shopIdentity.url}/dietetica-sur-local-2026.webp`,
    logo: `${shopIdentity.url}/logo-sur-actual.webp`,
    address: {
      '@type': 'PostalAddress',
      streetAddress: street,
      addressLocality: shopIdentity.city,
      addressRegion: shopIdentity.region,
      addressCountry: 'AR',
    },
    ...(contact.telephone ? {telephone: contact.telephone} : {}),
    hasMap: localMapUrl(settings),
    sameAs: socialProfiles(settings || defaultSettings).map(profile => profile.url),
  };
}

export function jsonLdText(data) {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
