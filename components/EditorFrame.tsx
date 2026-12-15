'use client';
import {useEffect,useRef,type ReactNode} from 'react';
import {Icon} from './Icon';

export default function EditorFrame({title,className='',busy=false,closeLabel='Cerrar edición',onClose,actions,tabs,footer,step,children}:{title:string;className?:string;busy?:boolean;closeLabel?:string;onClose:()=>void;actions?:ReactNode;tabs?:ReactNode;footer:ReactNode;step?:string;children:ReactNode}){
 const overlay=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const viewport=window.visualViewport;let frame=0;
  const update=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{const node=overlay.current;if(!node)return;node.style.setProperty('--editor-viewport-height',`${viewport?.height||window.innerHeight}px`);node.style.setProperty('--editor-viewport-top',`${viewport?.offsetTop||0}px`);});};
  update();viewport?.addEventListener('resize',update);viewport?.addEventListener('scroll',update);window.addEventListener('resize',update);
  return()=>{cancelAnimationFrame(frame);viewport?.removeEventListener('resize',update);viewport?.removeEventListener('scroll',update);window.removeEventListener('resize',update);};
 },[]);
 return <div ref={overlay} className="modal-overlay admin-editor-overlay"><section className={`admin-editor-dialog ${className}`} role="dialog" aria-modal="true" aria-labelledby="admin-editor-title" data-sale-step={step}>
  <header className="editor-dialog-header"><h2 id="admin-editor-title">{title}</h2><div className="editor-header-actions">{actions}<button type="button" className="editor-icon-button" aria-label={closeLabel} disabled={busy} onClick={onClose}><Icon name="close" size={22}/></button></div></header>
  {tabs}
  <div className="editor-dialog-body">{children}</div>
  <footer className="editor-dialog-footer">{footer}</footer>
 </section></div>;
}
