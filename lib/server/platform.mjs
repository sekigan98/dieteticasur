import {DEFAULT_CONTACT_EMAIL,TERMS_VERSION} from '../legal.mjs';
import {fail} from './validation.mjs';
import {validCUIT} from '../fiscal.mjs';
export async function platformSettings(db){const row=(await db.query("SELECT data FROM deltha_platform WHERE key='public'",[])).rows[0];return {brand:'Deltha',legalName:'Tomás Ariel Romeo',cuit:'20413331502',address:'',contactEmail:DEFAULT_CONTACT_EMAIL,phone:'',termsReviewed:false,...row?.data,termsVersion:TERMS_VERSION};}
export function legalReady(settings){return !!settings.legalName&&validCUIT(settings.cuit)&&!!settings.address&&!!settings.contactEmail&&settings.termsReviewed===true;}
export async function commercialReady(db){const settings=await platformSettings(db);if(!legalReady(settings))fail('La contratación está pausada hasta completar los datos comerciales y condiciones de Deltha.',503);return settings;}
export async function acceptTerms(db,user){await db.query('UPDATE deltha_users SET terms_version=$1 WHERE id=$2',[TERMS_VERSION,user.id]);return{message:'Condiciones aceptadas.',termsVersion:TERMS_VERSION};}
