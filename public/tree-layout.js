// One displayed card per person, including shared ancestors of multiple children.
export function buildTreeLayout({rootIds,people,relationships,direction='ancestors',depth=2,expanded=new Set(),collapsed=new Set(),cardWidth=210,rowGap=105,maxDepth=Infinity}){
 const byId=new Map(people.map(p=>[p.id,p])),nodes=[],edges=[],placed=new Map(),step=cardWidth+30;
 const adjacent=id=>relationships.filter(r=>r.type==='parent'&&(direction==='ancestors'?r.toId===id:r.fromId===id)).map(r=>({r,id:direction==='ancestors'?r.fromId:r.toId})).filter(x=>x.id!==id&&byId.has(x.id));
 function add(id,level){if(placed.has(id))return placed.get(id);const p=byId.get(id);if(!p)return;const n={id,p,level,x:27+level*step,y:0,isRoot:rootIds.includes(id)};placed.set(id,n);nodes.push(n);return n;}
 for(const id of rootIds)add(id,0);
 for(let i=0;i<nodes.length;i++){
  // Manual expansion can follow every known generation; placed keeps cycles finite.
  const n=nodes[i],next=adjacent(n.id);n.hasNext=next.length>0&&n.level<maxDepth;n.open=n.hasNext&&!collapsed.has(n.id)&&(n.level<depth||expanded.has(n.id));
  if(n.open)for(const {r,id} of next){const b=add(id,n.level+1);edges.push({a:n,b,tentative:/research|genealogy|index|qualified|candidate|provisional/i.test(r.status||'')});}
 }
 const maxLevel=Math.max(0,...nodes.map(n=>n.level));
 for(let level=maxLevel;level>=0;level--){
  const column=nodes.filter(n=>n.level===level),targets=column.map((n,i)=>{const next=edges.filter(e=>e.a===n&&e.b.level>level).map(e=>e.b.y);return next.length?next.reduce((a,b)=>a+b,0)/next.length:60+i*rowGap;});
  column.forEach((n,i)=>{n.y=i?Math.max(targets[i],column[i-1].y+rowGap):targets[i];});
  // Keep a group of siblings centered on its shared parents without overlapping.
  const shift=column.reduce((a,n,i)=>a+n.y-targets[i],0)/(column.length||1);column.forEach(n=>n.y-=shift);
 }
 const offset=60-Math.min(60,...nodes.map(n=>n.y));nodes.forEach(n=>n.y+=offset);
 return {nodes,edges,maxLevel,width:Math.max(550,maxLevel*step+cardWidth+54),height:Math.max(490,...nodes.map(n=>n.y+128))};
}
