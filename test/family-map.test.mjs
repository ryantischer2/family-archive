import test from 'node:test';
import assert from 'node:assert/strict';
import {locatePerson,buildFamilyMap} from '../frontend/public/family-map-model.js';

test('map keeps every person, without inheriting places from relatives or stories',()=>{
 const data=buildFamilyMap([{id:'a',name:'A',place:'Milwaukee, Wisconsin'},{id:'b',name:'B',place:'',bio:'Her mother was born in Poland.'}]);
 assert.equal(data.entries.length,2);assert.equal(data.mapped,1);
 assert.equal(data.entries[1].unmappedReason,'Place not recorded');
 assert.deepEqual(data.entries[1].locations,[]);
});
test('multiple recorded places remain separate, without redundant country and state pins',()=>{
 const e=locatePerson({place:'Milwaukee, Wisconsin (birth); Rogers, Arkansas (death)'});
 assert.deepEqual(e.locations.map(l=>l.id),['milwaukee','rogers']);
 assert.equal(e.raw,'Milwaukee, Wisconsin (birth); Rogers, Arkansas (death)');
 assert.deepEqual(locatePerson({place:'Egolzwil, Luzern, Switzerland; Wisconsin'}).locations.map(l=>l.id),['egolzwil','wi']);
});
test('ambiguous historical villages never become an unrelated modern town pin',()=>{
 assert.equal(locatePerson({place:'Łobez / Lobes, historic Kreis Pleschen (probable Polish identity)'}).locations.length,0);
 const e=locatePerson({place:'Chwalęcinek, Poland (parish confirmation pending)'});
 assert.equal(e.uncertain,true);assert.equal(e.locations[0].id,'pl');assert.equal(e.locations[0].precision,'Country only');
 assert.equal(locatePerson({place:'Chociszewo, historical Kreis Wongrowitz, Posen; exact modern locality under review'}).unmappedReason,'Location needs review');
});
test('common town names require geographic context and broad places stay broad',()=>{
 assert.deepEqual(locatePerson({place:'Monroe, Louisiana'}).locations,[]);
 assert.deepEqual(locatePerson({place:'Kirchberg, Bern, Switzerland'}).locations.map(l=>l.id),['ch']);
 assert.deepEqual(locatePerson({place:'Kirchberg, St. Gallen; Wisconsin'}).locations.map(l=>l.id),['kirchberg','wi']);
 assert.equal(locatePerson({place:'New York; Wisconsin (genealogy)'}).locations.find(l=>l.id==='ny').precision,'Region only');
 assert.deepEqual(locatePerson({place:'Sheboygan Falls, Wisconsin'}).locations.map(l=>l.id),['sheboygan-falls']);
});
test('research qualifications survive matching even when location itself is identifiable',()=>{
 assert.equal(locatePerson({place:'Poland in censuses; Latvia in family testimony'}).uncertain,true);
 assert.equal(locatePerson({place:'Milwaukee, Wisconsin',status:'Needs research'}).uncertain,true);
 assert.equal(locatePerson({place:'Milwaukee, Wisconsin',status:'Record-supported'}).uncertain,false);
});
test('place counts count each person once per place and remain correct after data changes',()=>{
 const people=[{id:'1',place:'Milwaukee; Milwaukee, Wisconsin'},{id:'2',place:'Milwaukee, Wisconsin'}];
 assert.equal(buildFamilyMap(people).places[0].entries.length,2);
 people[1].place='Poland';
 const updated=buildFamilyMap(people);
 assert.equal(updated.mapped,2);assert.equal(updated.places.length,2);
 assert.equal(updated.places.find(p=>p.id==='milwaukee').entries.length,1);
});
