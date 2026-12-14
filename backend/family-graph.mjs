// One adjacency index per query avoids re-scanning every edge for each generation.
// The HTTP API bounds depth and output size; cycles and shared ancestors stay finite.
export function familySubgraph({rootId,people,relationships,direction,depth,maxPeople=1000}){
 const byId=new Map(people.map(person=>[person.id,person]));
 const adjacent=new Map();
 for(const edge of relationships){
  if(edge.type!=='parent'||!byId.has(edge.fromId)||!byId.has(edge.toId))continue;
  const key=direction==='ancestors'?edge.toId:edge.fromId;
  if(!adjacent.has(key))adjacent.set(key,[]);adjacent.get(key).push(edge);
 }
 const ids=new Set([rootId]),edges=new Map();let frontier=[rootId],truncated=false;
 for(let level=0;level<depth&&frontier.length;level++){
  const next=[];
  for(const id of frontier)for(const edge of adjacent.get(id)||[]){
   const other=direction==='ancestors'?edge.fromId:edge.toId;
   if(!ids.has(other)){if(ids.size>=maxPeople){truncated=true;continue;}ids.add(other);next.push(other);}
   edges.set(edge.id,{...edge,version:edge.version||1});
  }
  frontier=next;
 }
 return {rootId,direction,depth,people:[...ids].map(id=>byId.get(id)),relationships:[...edges.values()],truncated};
}
