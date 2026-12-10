export const socialNetworks=[
 {id:'instagram',label:'Instagram',base:'https://www.instagram.com/',pattern:/^[a-zA-Z0-9._]{1,30}$/},
 {id:'facebook',label:'Facebook',base:'https://www.facebook.com/',pattern:/^[a-zA-Z0-9.]{1,80}$/},
 {id:'tiktok',label:'TikTok',base:'https://www.tiktok.com/@',pattern:/^[a-zA-Z0-9._]{1,50}$/},
 {id:'youtube',label:'YouTube',base:'https://www.youtube.com/@',pattern:/^[\p{L}\p{N}_.-]{1,50}$/u},
 {id:'x',label:'X',base:'https://x.com/',pattern:/^[a-zA-Z0-9_]{1,15}$/}
];
export function socialHandle(network,value){const handle=String(value??'').trim().replace(/^@/,'').normalize('NFC');if(handle&&!network.pattern.test(handle))throw Error('Revisá el usuario de '+network.label+'. Ingresá solo el @usuario, sin enlaces ni espacios.');return handle;}
export function socialProfiles(shop){return socialNetworks.flatMap(network=>{try{const handle=socialHandle(network,shop.socials?.[network.id]??(network.id==='instagram'?shop.instagram:''));return handle?[{id:network.id,label:network.label,handle,url:network.base+encodeURIComponent(handle)+'/'}]:[];}catch{return[];}});}
