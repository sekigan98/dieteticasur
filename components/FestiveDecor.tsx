'use client';
import {useEffect,useId,useRef,useState} from 'react';
import type {CSSProperties} from 'react';
import type {Settings} from '../lib/types';

function Glint({x,y,size=5,color='#d6b66b'}:{x:number;y:number;size?:number;color?:string}){
  return <path d="M0-5 1.1-1.1 5 0 1.1 1.1 0 5-1.1 1.1-5 0-1.1-1.1Z" transform={`translate(${x} ${y}) scale(${size/10})`} fill={color}/>;
}
function Pine({mirror=false}:{mirror?:boolean}){
  return <g transform={mirror?'translate(180 0) scale(-1 1)':undefined} strokeLinecap="round"><path d="M3 100Q12 91 28 94" fill="none" stroke="#6b7050" strokeWidth="1"/>{[0,1,2,3].map(i=><g key={i} transform={`translate(${5+i*5} ${97-i*.7}) rotate(${-22+i*7})`} stroke={i%2?'#647d5a':'#365e43'} strokeWidth="1.2"><path d="m0 0-2-6m2 6 2-7m-1 8 5-5"/></g>)}<circle cx="24" cy="94" r="1.8" fill="#b9483d"/><circle cx="27" cy="96" r="1.5" fill="#d06a52"/></g>;
}
function Blossom({x,y,scale=1}:{x:number;y:number;scale?:number}){
  return <g transform={`translate(${x} ${y}) scale(${scale})`}>{[0,72,144,216,288].map(angle=><ellipse key={angle} cx="0" cy="-3" rx="2" ry="3.5" fill="#d7a2b0" stroke="#fbf4eb" strokeWidth=".6" transform={`rotate(${angle})`}/>)}<circle r="1.4" fill="#cda455"/></g>;
}

/** Los adornos rodean la marca original: no se sustituye su tipografía ni se colocan emojis encima. */
export function LogoAccessory({theme}:{theme?:string}){
  const unique=useId().replace(/:/g,''),red=`${unique}-red`,orange=`${unique}-orange`;
  if(!theme||theme==='off')return null;
  return <span className={`logo-accessory accessory-${theme}`} aria-hidden="true"><svg viewBox="0 0 180 100" fill="none" overflow="visible">
    <defs><linearGradient id={red} x1="24" y1="-9" x2="55" y2="21" gradientUnits="userSpaceOnUse"><stop stopColor="#e96653"/><stop offset=".55" stopColor="#bd3836"/><stop offset="1" stopColor="#8c292e"/></linearGradient><radialGradient id={orange}><stop stopColor="#efb15d"/><stop offset="1" stopColor="#c57437"/></radialGradient></defs>
    {theme==='christmas'&&<><Pine/><Pine mirror/><g transform="rotate(-13 39 10)"><path d="M23 10C27-3 35-12 44-10 52-8 54 1 63 4L53 9 46 5 46 15Z" fill={`url(#${red})`}/><path d="M28 8Q35-4 43-6" stroke="#ffb091" strokeWidth="1.3" opacity=".55"/><path d="M20 10Q34 6 49 12L48 19Q33 13 19 17Z" fill="#fffaf0" stroke="#d5ccbb" strokeWidth=".5"/>{[23,28,33,38,43,47].map((x,i)=><circle key={x} cx={x} cy={i<3?12:13.5} r="2.4" fill="#fffdf6"/>)}<circle cx="63" cy="4" r="4.5" fill="#fffaf0" stroke="#e3d7c5" strokeWidth=".6"/><circle cx="62" cy="2.7" r="2.4" fill="#fff"/></g><Glint x={167} y={10} size={4} color="#fffdf5"/></>}
    {theme==='newyear'&&<><path d="m5 91 8 5 10 1m134 0 10-1 8-5" stroke="#d7ba78" strokeWidth=".8"/><Glint x={8} y={12} size={5}/><Glint x={168} y={8} size={6}/><Glint x={176} y={22} size={3}/><Glint x={5} y={80} size={3}/><Glint x={153} y={97} size={4}/><circle cx="161" cy="4" r=".8" fill="#cfac60"/><circle cx="17" cy="17" r=".65" fill="#cfac60"/></>}
    {theme==='halloween'&&<><g transform="rotate(-10 37 8)"><path d="M24 10 39-14 49 8Z" fill="#3f384b"/><path d="m34-4 5-10 3 18" fill="#54445f"/><path d="M23 8Q37 5 54 10L56 14Q38 10 20 13Z" fill="#453747"/><path d="m27 6 20-1 1 4-23 1Z" fill="#bd7549"/><rect x="35" y="5" width="5" height="4" rx=".6" stroke="#eac875" strokeWidth="1.2"/></g><path d="M172 6a6 6 0 1 0 3 10 6.7 6.7 0 0 1-3-10" fill="#d9b980"/><g transform="translate(161 88)"><path d="M0-6q-2-4 1-5" stroke="#63734c" strokeWidth="1.6"/><ellipse rx="9" ry="7" fill={`url(#${orange})`}/><ellipse rx="5.5" ry="7" stroke="#aa672d" strokeWidth=".65"/><path d="m-4-1 2-2 1 3m3-1 2-2 1 3m-6 3q3 2 6-1" fill="#624534"/></g><Glint x={9} y={85} size={3} color="#c99a5e"/></>}
    {theme==='easter'&&<><path d="M3 98q10-12 25-2m133-2q8-5 16 2" stroke="#90a16f" strokeWidth="1"/><g transform="translate(10 91) rotate(-18)"><ellipse rx="4.5" ry="6.5" fill="#d2b2bc"/><path d="M-4-1h8M-3 2h6" stroke="#fff5e6" strokeWidth="1"/></g><g transform="translate(19 94) rotate(14)"><ellipse rx="3.8" ry="5.5" fill="#adc2aa"/><path d="m-3 0 2-1 2 2 2-1" stroke="#fff8e9" strokeWidth=".8"/></g><Blossom x={172} y={12} scale={.65}/><path d="M173 18q-6 1-5 7 6-1 5-7" fill="#879e72"/></>}
    {theme==='spring'&&<><path d="M3 98q5-16 20-13m145-65q8-7 7-17" stroke="#718b67" strokeWidth=".9"/><path d="M8 94q-7-6-5-11 8 2 5 11m8-6q-1-9 5-11 4 7-5 11m158-75q-8-1-9-6 8-2 9 6" fill="#91a57b"/><Blossom x={11} y={85} scale={.8}/><Blossom x={25} y={84} scale={.5}/><Blossom x={173} y={7} scale={.65}/></>}
    {theme==='national'&&<><path d="M1 92q15-5 30 4l-1 4q-15-8-29-4m148 0q15-9 30-4v4q-15-4-29 4" fill="#8cbacb"/><path d="M2 93q14-3 28 4m120 0q15-7 28-4" stroke="#fffaf0" strokeWidth="1.5"/><g transform="translate(171 11)">{Array.from({length:10},(_,i)=><ellipse key={i} cy="-3.4" rx="1.5" ry="3.4" fill={i%2?'#faf7ea':'#9cc8db'} transform={`rotate(${i*36})`}/>)}<circle r="2.1" fill="#e2bf66"/></g></>}
  </svg></span>;
}

type ParticleKind='snow'|'star'|'bat'|'petal'|'confetti';
function ParticleShape({kind,index}:{kind:ParticleKind;index:number}){
  if(kind==='snow')return <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">{index%4===0?<circle cx="12" cy="12" r="5" fill="#fffefa" stroke="#bbcfc9" strokeWidth=".7"/>:<><path d="M12 2v20M3.34 7l17.32 10M3.34 17 20.66 7M9 5l3 3 3-3M9 19l3-3 3 3M4 10l4-1-1-4m10 14-1-4 4-1M4 14l4 1-1 4M17 5l-1 4 4 1" stroke="#b6c9c5" strokeWidth="1.7" strokeLinecap="round"/><path d="M12 2v20M3.34 7l17.32 10M3.34 17 20.66 7" stroke="#fffefa" strokeWidth="1" strokeLinecap="round"/></>}</svg>;
  if(kind==='star')return <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d={index%3===0?'m10 1 2.2 6 6.3.3-5 4 1.7 6.2-5.2-3.6-5.2 3.6 1.7-6.2-5-4 6.3-.3Z':'m10 0 1.8 8.2L20 10l-8.2 1.8L10 20l-1.8-8.2L0 10l8.2-1.8Z'}/></svg>;
  if(kind==='bat')return <svg viewBox="0 0 32 16" fill="currentColor" aria-hidden="true"><path d="M16 5 14 1l-1 4C7-2 1 1 0 7q5-2 6 4 4-3 7 3l3 2 3-2q3-6 7-3 1-6 6-4-1-6-13-2l-1-4Z"/></svg>;
  if(kind==='confetti')return <svg viewBox="0 0 10 16" fill="currentColor" aria-hidden="true"><path d="m1 2 6-2 2 13-6 2Z"/></svg>;
  return <svg viewBox="0 0 16 22" fill="currentColor" aria-hidden="true"><path d="M8 1C-5 8 2 21 10 21 17 15 17 7 8 1Z"/><path d="M8 5q-3 7 1 12" stroke="#fff8ed" strokeWidth=".6" opacity=".7"/></svg>;
}

const bandHeight=900;
type ParticleBand={index:number;phase:number};

function particles(theme:string,contained:boolean,band?:ParticleBand){
  const count=contained?22:32;
  const index=band?.index??0;
  return Array.from({length:count},(_,i)=>{
    const kind:ParticleKind=theme==='christmas'?'snow':theme==='newyear'?'star':theme==='halloween'?(i%5===0?'bat':'star'):theme==='national'?'confetti':'petal';
    const size=kind==='snow'?(i%4===0?3.8+i%3*.4:7.5+i%5*1.15):kind==='star'?2.2+i%5*.45:kind==='bat'?11+i%3:kind==='confetti'?3+i%3*.4:4+i%4*.6;
    const duration=(contained?12:20)+i%7*2.1;
    const phase=((band?.phase??0)+index*7.13+i*2.31+1)%duration;
    const style={left:`${(i*17.39+index*12.83+3)%98}%`,width:`${size}px`,height:`${kind==='confetti'?size*1.6:size}px`,animationDuration:`${duration}s`,animationDelay:`${-phase}s`,'--drift':`${(i%2?1:-1)*(8+i%4*5)}px`,'--particle-opacity':`${kind==='snow' ? .45+i%5*.075 : .32+i%5*.065}`,'--sway-duration':`${3+i%4*.8}s`,'--twinkle-duration':`${3.8+i%4*.9}s`} as CSSProperties;
    return <span className={`festive-particle particle-${kind} particle-tone-${i%3}`} key={i} style={style}><span className="festive-particle-drift"><ParticleShape kind={kind} index={i}/></span></span>;
  });
}

export default function FestiveDecor({settings,contained=false}:{settings:Settings;contained?:boolean}){
  const theme=settings.festivity?.theme;
  const active=!!theme&&theme!=='off'&&settings.festivity?.animations===true;
  const layer=useRef<HTMLDivElement>(null);
  const [bands,setBands]=useState<ParticleBand[]>([]);

  useEffect(()=>{
    const node=layer.current;
    if(!node||!active||contained)return;
    let first=-1,last=-1,frame=0;

    function updateBands(){
      frame=0;
      if(!node)return;
      const {top,height}=node.getBoundingClientRect();
      const start=Math.max(0,Math.floor(-top/bandHeight)-1);
      const end=Math.min(Math.ceil(height/bandHeight)-1,Math.floor((window.innerHeight-top)/bandHeight)+1);
      if(start===first&&end===last)return;
      first=start;
      last=end;
      // Conservá la fase de las bandas existentes e iniciá las nuevas en el tiempo actual.
      const phase=performance.now()/1000;
      setBands(current=>Array.from({length:Math.max(0,end-start+1)},(_,offset)=>{
        const index=start+offset;
        return current.find(band=>band.index===index)??{index,phase};
      }));
    }

    function schedule(){
      if(!frame)frame=requestAnimationFrame(updateBands);
    }

    updateBands();
    const resize=typeof ResizeObserver==='undefined'?null:new ResizeObserver(schedule);
    resize?.observe(node);
    window.addEventListener('scroll',schedule,{passive:true});
    window.addEventListener('resize',schedule);
    return()=>{
      resize?.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll',schedule);
      window.removeEventListener('resize',schedule);
    };
  },[active,contained]);

  if(!active||!theme)return null;
  return <div ref={layer} className={`festive-decoration festive-${theme} is-animated ${contained?'is-contained':''}`} aria-hidden="true" style={contained?undefined:{'--fall-distance':`${bandHeight}px`} as CSSProperties}>
    {contained?particles(theme,true):bands.map(band=><div className="festive-band" key={band.index} style={{top:band.index*bandHeight,height:bandHeight}}>{particles(theme,false,band)}</div>)}
  </div>;
}
