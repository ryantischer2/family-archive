import {test} from 'node:test';
import assert from 'node:assert/strict';
import {annualDate,nextOccurrence,buildFamilyDates,relationshipWeddingDate} from '../public/family-dates-model.js';
test('calendar dates handle archive formats without inventing days or resolving conflicts',()=>{
 for(const raw of ['1915-09-02','September 2, 1915','2 September 1915 (family list)','09/02/1915'])assert.equal(annualDate(raw).month,9);
 assert.equal(annualDate('June 12').day,12);assert.equal(annualDate('2000-06-12').year,2000);
 for(const raw of ['1915','1915-09','March 1892 (day disputed)','about May 2, 1915','1900-02-29','1944-06-31','1881-01-03; 1880-01-02','June 3 or 4, 1900','1929-08-19 (year overwritten)','1881-11-27 (Swiss certificate); 28 on draft / 24 in family genealogy'])assert(!annualDate(raw).month,raw);
 const differentYears=annualDate('1945-04-02 (obituary); 1944-04-02 in family list');assert.equal(differentYears.day,2);assert.equal(differentYears.month,4);assert.equal(differentYears.year,null);assert.equal(differentYears.yearVaries,true);
});
test('next occurrences cross year boundaries and keep leap day on February 29',()=>{
 assert.deepEqual(nextOccurrence(12,31,new Date(2026,11,31)),{date:'2026-12-31',days:0});
 assert.deepEqual(nextOccurrence(1,1,new Date(2026,11,31)),{date:'2027-01-01',days:1});
 assert.equal(nextOccurrence(2,29,new Date(2025,2,1)).date,'2028-02-29');
});
test('anniversaries use explicit wedding evidence and clearing a date does not revive old notes',()=>{
 assert.equal(relationshipWeddingDate({note:'Obituary: married 23 February 1974.'}).day,23);
 assert(!relationshipWeddingDate({note:'Wife in the 1950 census; obituary 2011.'}).month);
 assert(!relationshipWeddingDate({note:'Marriage 23 February 1974 conflicts with 24 February.'}).month);
 assert(!relationshipWeddingDate({marriageDate:'',note:'Married 23 February 1974.'}).month);
});
test('calendar separates usable dates, unresolved dates, and partner pairs with no wedding date',()=>{
 const state={people:[{id:'a',name:'A',birth:'1977',bio:'Born 28 November 1977 to two parents.',death:''},{id:'b',name:'B',birth:'1900-03-04',death:'1980-06-01'},{id:'c',name:'C',birth:'March 1892 (day disputed)',bio:'Her father was born 2 May 1870.'}],relationships:[{id:'r1',type:'partner',fromId:'a',toId:'b',marriageDate:'June 12, 1975'},{id:'r2',type:'partner',fromId:'b',toId:'c'}]};
 const data=buildFamilyDates(state,new Date(2026,0,1));assert.equal(data.events.length,4);assert.equal(data.review.length,1);assert.equal(data.missingWeddings.length,1);
 assert(data.events.some(e=>e.id==='birth-a'&&e.month===11&&e.origin==='Opening profile story'));
 assert(!data.events.some(e=>e.id==='birth-c'));assert(data.events.some(e=>e.id==='birth-b'&&e.label==='Birthday remembrance'));
});
