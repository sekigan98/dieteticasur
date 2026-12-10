// Una lectora HID escribe una ráfaga y termina en Enter. La escritura normal queda intacta.
export function scannerKey(state,event,now){
 if(event.ctrlKey||event.metaKey||event.altKey||event.isComposing||event.repeat)return {text:'',last:0,start:0};
 const fresh=!state.last||now-state.last>65;
 if(event.key==='Enter'){
  const code=!fresh&&state.text.length>=4&&state.text.length<=64&&(state.last-state.start)/Math.max(1,state.text.length-1)<=35?state.text:null;
  return {text:'',last:0,start:0,...(code?{code}:{})};
 }
 if(event.key.length!==1)return event.key==='Shift'?state:{text:'',last:0,start:0};
 const text=(fresh?'':state.text)+event.key;
 return {text:text.length<=64?text:'',last:now,start:fresh?now:state.start};
}
export function scannerEditable(target){return !!target?.closest?.('input,textarea,select,[contenteditable="true"],[role="textbox"]');}
