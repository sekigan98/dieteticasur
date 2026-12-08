'use client';
import {useState} from 'react';
import {normalizeName} from '../lib/catalog.mjs';
import {catalogCategories,cleanCategories,productCategories,renameCategory,removeCategory} from '../lib/product-options.mjs';
import type {Catalog} from '../lib/types';
export default function CategoriesPanel({catalog,onChange}:{catalog:Catalog;onChange:(c:Catalog)=>void}){
  const [name,setName]=useState(''),[error,setError]=useState(''),[pending,setPending]=useState('');
  const [query,setQuery]=useState(''),[editing,setEditing]=useState(''),[draft,setDraft]=useState('');
  const categories=catalogCategories(catalog) as string[];
  const visible=categories.filter(category=>normalizeName(category).includes(normalizeName(query)));
  return <section className="categories-panel">
    <h2>Administrá tus categorías.</h2>
    <p>Organizá los productos. Creá o renombrá categorías y guardá el catálogo para aplicar los cambios.</p>
    <form className="category-create" onSubmit={e=>{e.preventDefault();try{
      if(!name.trim())throw new Error('Ingresá un nombre de categoría.');
      const next=cleanCategories([...categories,name]);
      if(next.length===categories.length)throw new Error('Esa categoría ya existe.');
      onChange({...catalog,categories:next});setName('');setQuery('');setError('');
    }catch(e){setError((e as Error).message);}}}>
      <label className="form-label">Nueva categoría<input required value={name} maxLength={60} onChange={e=>setName(e.target.value)} placeholder="Ej.: Desayuno"/></label>
      <button className="button primary">Crear categoría</button>
    </form>
    {error&&<p className="error-box" role="alert">{error}</p>}
    <label className="form-label category-search">Buscar categoría<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nombre de la categoría"/></label>
    <p className="admin-filter-count" role="status">{visible.length} de {categories.length} categorías</p>
    <div className="category-manager-list">{visible.map(category=>{
      const count=catalog.products.filter(p=>productCategories(p).includes(category)).length;
      return <article className="category-card" key={category}>
        {editing===category?<form className="category-rename" onSubmit={e=>{e.preventDefault();try{
          onChange(renameCategory(catalog,category,draft) as Catalog);setEditing('');setError('');
        }catch(e){setError((e as Error).message);}}}>
          <label className="form-label">Nombre de la categoría<input autoFocus required value={draft} onChange={e=>setDraft(e.target.value)} maxLength={60} aria-label={`Nombre de categoría ${category}`}/></label>
          <div className="category-card-actions"><button className="button primary" type="submit">Aplicar nombre</button><button className="button outline" type="button" onClick={()=>setEditing('')}>Cancelar</button></div>
        </form>:<>
          <div className="category-card-info"><h3>{category}</h3><small>{count} {count===1?'producto':'productos'}</small></div>
          <div className="category-card-actions">
            <button type="button" className="button outline" aria-label={`Renombrar ${category}`} onClick={()=>{setEditing(category);setDraft(category);setError('');}}>Renombrar</button>
            <button type="button" className="text-link" aria-label={`Quitar ${category}`} disabled={category==='Sin categoría'&&catalog.products.some(p=>productCategories(p).length===1&&productCategories(p)[0]===category)} onClick={()=>setPending(category)}>Quitar</button>
          </div>
        </>}
      </article>;
    })}</div>
    {!visible.length&&<p className="empty-state">No hay categorías con ese nombre.</p>}
    {pending&&<div className="modal-overlay"><section className="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="category-remove-title"><h2 id="category-remove-title">¿Quitar {pending}?</h2><p>No se eliminan productos. Conservan sus otras categorías; los que queden sin ninguna pasan a Sin categoría.</p><div className="modal-actions"><button className="button outline" onClick={()=>setPending('')}>Cancelar</button><button className="button danger" onClick={()=>{onChange(removeCategory(catalog,pending) as Catalog);setPending('');if(editing===pending)setEditing('');}}>Quitar del borrador</button></div></section></div>}
  </section>;
}
