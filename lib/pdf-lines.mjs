// Reconstrucción geométrica. Evita duplicar las capas que Canva usa para colorear texto.
export function pdfItemsToLines(items) {
  const rows=[];
  const seen=[];
  for(const item of items) {
    if(!('str' in item)||!item.str.trim())continue;
    const x=item.transform[4],y=item.transform[5],height=item.height||10;
    if(seen.some(p=>p.text===item.str&&Math.abs(p.x-x)<0.5&&Math.abs(p.y-y)<0.5))continue;
    seen.push({x,y,text:item.str});
    const tolerance=Math.max(4,height*0.45);
    let row=rows.filter(r=>Math.abs(r.y-y)<=tolerance).sort((a,b)=>Math.abs(a.y-y)-Math.abs(b.y-y))[0];
    if(!row){row={y,items:[]};rows.push(row);}
    row.items.push({x,text:item.str,width:item.width});
  }
  return rows.sort((a,b)=>b.y-a.y).map(row=>{
    const ordered=row.items.sort((a,b)=>a.x-b.x);let line='',right=-Infinity;
    for(const item of ordered){const gap=item.x-right;if(line&&gap>1.4&&!/\s$/.test(line)&&!/^\s/.test(item.text))line+=' ';line+=item.text;right=Math.max(right,item.x+item.width);}
    return line.replace(/\s+/g,' ').trim();
  }).join('\n');
}
