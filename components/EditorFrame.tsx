'use client';
import {useId,type ReactNode} from 'react';
import {Icon} from './Icon';

export default function EditorFrame({title,className='',busy=false,closeLabel='Cerrar edición',onClose,actions,tabs,footer,step,children}:{title:string;className?:string;busy?:boolean;closeLabel?:string;onClose:()=>void;actions?:ReactNode;tabs?:ReactNode;footer:ReactNode;step?:string;children:ReactNode}){
 const titleId=useId();
 return <div className="modal-overlay admin-editor-overlay"><section className={`admin-editor-dialog ${className}`} role="dialog" aria-modal="true" aria-labelledby={titleId} data-sale-step={step}>
  <header className="editor-dialog-header"><h2 id={titleId}>{title}</h2><div className="editor-header-actions">{actions}<button type="button" className="editor-icon-button" aria-label={closeLabel} disabled={busy} onClick={onClose}><Icon name="close" size={22}/></button></div></header>
  {tabs}
  <div className="editor-dialog-body">{children}</div>
  <footer className="editor-dialog-footer">{footer}</footer>
 </section></div>;
}
