import test from 'node:test';import assert from 'node:assert/strict';
import {familySubgraph} from '../backend/family-graph.mjs';
import {readFileSync} from 'node:fs';
const demo=JSON.parse(readFileSync(new URL('../examples/lincoln/seed.json',import.meta.url)));
test('expanded historical example connects ten generations in both directions',()=>{
 const ancestors=familySubgraph({rootId:'robert-bud-beckwith',...demo,direction:'ancestors',depth:20});
 assert.ok(ancestors.people.some(p=>p.id==='samuel-lincoln'));
 const descendants=familySubgraph({rootId:'samuel-lincoln',...demo,direction:'descendants',depth:20});
 assert.ok(descendants.people.some(p=>p.id==='robert-bud-beckwith'));
 const limited=familySubgraph({rootId:'robert-bud-beckwith',...demo,direction:'ancestors',depth:8});
 assert.ok(!limited.people.some(p=>p.id==='samuel-lincoln'));
 // Step-parenting must not create biological paths into the president's ancestry.
 assert.ok(!ancestors.people.some(p=>p.id==='sarah-bush-lincoln'));
});
test('graph traversal deduplicates shared parents, skips dangling edges and bounds cycles',()=>{
 const people=['a','b','c','d'].map(id=>({id}));
 const relationships=[['a','b'],['a','c'],['b','d'],['c','d'],['d','a'],['absent','d']].map(([fromId,toId],i)=>({id:'r'+i,type:'parent',fromId,toId}));
 const graph=familySubgraph({rootId:'d',people,relationships,direction:'ancestors',depth:20});
 assert.equal(graph.people.length,4);assert.equal(graph.relationships.length,5);
 const bounded=familySubgraph({rootId:'d',people,relationships,direction:'ancestors',depth:20,maxPeople:2});
 assert.equal(bounded.people.length,2);assert.equal(bounded.truncated,true);
 assert.ok(bounded.relationships.every(r=>bounded.people.some(p=>p.id===r.fromId)&&bounded.people.some(p=>p.id===r.toId)));
});
