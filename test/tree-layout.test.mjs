import test from 'node:test';import assert from 'node:assert/strict';
import {buildTreeLayout} from '../frontend/public/tree-layout.js';
test('expansion reaches distant ancestors and terminates with cycles and shared parents',()=>{
 const people=Array.from({length:10},(_,i)=>({id:'p'+i}));
 const relationships=people.slice(1).map((p,i)=>({fromId:p.id,toId:'p'+i,type:'parent'}));
 relationships.push({fromId:'p0',toId:'p9',type:'parent'});
 const expanded=new Set(people.map(p=>p.id));
 const layout=buildTreeLayout({rootIds:['p0','p1'],people,relationships,depth:1,expanded});
 assert.equal(layout.nodes.length,10);assert.equal(new Set(layout.nodes.map(n=>n.id)).size,10);assert.ok(layout.maxLevel>=8);
 const collapsed=buildTreeLayout({rootIds:['p0'],people,relationships,depth:1,expanded,collapsed:new Set(['p1'])});assert.equal(collapsed.nodes.length,2);
});
