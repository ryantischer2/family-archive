import './vendor/leaflet/leaflet.js';
import {buildFamilyMap,normalizePlace} from './family-map-model.js?v=20261214-map-1';

export function createFamilyMap({getState,esc,avatar,shortYears}){
 const $=selector=>document.querySelector(selector),L=window.L;
 let map,layer,model,selectedPlace='',limit=30,visible=[],tileErrors=0;
 function init(){
  if(map)return;
  map=L.map('family-map-canvas',{scrollWheelZoom:false,minZoom:2,maxZoom:12,worldCopyJump:true}).setView([43,-35],3);
  // Ordinary interactive tiles only. No background geocoding or offline prefetch.
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
   maxZoom:19,referrerPolicy:'strict-origin-when-cross-origin',
   attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>'
  }).on('tileerror',()=>{if(++tileErrors>=3)$('#map-tile-note').hidden=false;}).addTo(map);
  layer=L.layerGroup().addTo(map);
  map.on('zoomend moveend',drawMarkers);
 }
 function currentEntries(){
  const q=normalizePlace($('#map-search').value.trim()),mode=$('#map-mode').value,country=$('#map-country').value;
  return model.entries.filter(e=>(!q||normalizePlace([e.person.name,e.raw,...e.locations.map(l=>l.label)].join(' ')).includes(q))&&
   (mode!=='mapped'||e.locations.length)&&(mode!=='needed'||!e.locations.length)&&
   (!country||e.locations.some(l=>l.country===country)));
 }
 function placesFor(entries){
  const ids=new Set(entries.map(e=>e.person.id)),country=$('#map-country').value;
  return model.places.map(p=>({...p,entries:p.entries.filter(e=>ids.has(e.person.id))})).filter(p=>p.entries.length&&(!country||p.country===country));
 }
 function fitPlaces(places){
  if(places.length)map.fitBounds(places.map(p=>[p.lat,p.lng]),{padding:[45,45],maxZoom:places.length===1?7:6,animate:false});
  else map.setView([43,-35],3,{animate:false});
 }
 function drawMarkers(){
  if(!map||!layer)return;
  layer.clearLayers();
  // Group nearby locations on screen; zooming separates neighboring towns.
  const groups=[];
  for(const place of visible){
   const point=map.latLngToContainerPoint([place.lat,place.lng]);
   let group=groups.find(g=>g.point.distanceTo(point)<48);
   if(!group){group={point,places:[]};groups.push(group);}group.places.push(place);
  }
  for(const group of groups){
   const places=group.places,first=places[0],count=new Set(places.flatMap(p=>p.entries.map(e=>e.person.id))).size;
   const active=places.some(p=>p.id===selectedPlace),broad=places.every(p=>p.precision!=='Town / area');
   const label=places.length===1?`${first.label}: ${count} people. ${first.precision}.`:`${places.length} nearby places, ${count} people. Zoom to explore.`;
   const marker=L.marker([first.lat,first.lng],{keyboard:true,title:label,alt:label,icon:L.divIcon({
    className:`map-count-marker${active?' active':''}${broad?' broad':''}`,html:`<span>${count}</span>`,iconSize:[38,38],iconAnchor:[19,19]
   })}).addTo(layer).bindTooltip(esc(label),{direction:'top'});
   marker.getElement()?.setAttribute('aria-label',label);
   marker.on('click',()=>{
    if(places.length>1&&map.getZoom()<12){map.fitBounds(places.map(p=>[p.lat,p.lng]),{padding:[70,70],maxZoom:Math.min(12,map.getZoom()+3)});return;}
    choosePlace(first.id);
   });
  }
 }
 function choosePlace(id){
  selectedPlace=id;limit=30;renderLists();drawMarkers();
  const place=visible.find(p=>p.id===id);
  if(place)map.setView([place.lat,place.lng],Math.max(map.getZoom(),place.precision==='Town / area'?7:3));
  $('#map-people-title').focus({preventScroll:true});
  if(matchMedia('(max-width:850px)').matches)$('#map-people-title').scrollIntoView({behavior:'smooth',block:'start'});
 }
 function renderLists(){
  const entries=currentEntries().sort((a,b)=>a.person.name.localeCompare(b.person.name)),place=visible.find(p=>p.id===selectedPlace);
  const list=place?entries.filter(e=>e.locations.some(l=>l.id===place.id)):entries;
  $('#map-results').textContent=`${entries.length} people · ${visible.length} places${$('#map-mode').value==='needed'?' · add or clarify a place in each person’s profile':''}`;
  $('#map-place-list').innerHTML=visible.map(p=>`<button class="map-place${p.id===selectedPlace?' selected':''}" data-map-place="${esc(p.id)}" aria-pressed="${p.id===selectedPlace}"><span>${esc(p.label)}<small>${esc(p.precision)}</small></span><b>${p.entries.length}</b></button>`).join('')||'<p class="muted">No mapped places in this selection. Profiles below show what is still needed.</p>';
  $('#map-people-title').textContent=place?place.label:'People in this selection';
  $('#map-selection-note').textContent=place?`${place.precision} · ${list.length} people connected to this place. Read each recorded place below for context.`:'Open a person to read their story or add a recorded place. Some people appear at more than one location.';
  $('#map-clear').hidden=!place;
  $('#map-person-list').innerHTML=list.slice(0,limit).map(e=>`<article class="map-person"><button class="map-person-open" data-person="${esc(e.person.id)}">${avatar(e.person)}<span><strong>${esc(e.person.name)}</strong><small>${esc(shortYears(e.person))}</small></span><span aria-hidden="true">↗</span></button><p>${esc(e.raw||'Place not recorded')}</p><div class="map-person-tags">${e.uncertain?'<span class="map-evidence">Research lead / qualified record</span>':''}${!e.locations.length?`<span class="map-evidence">${esc(e.unmappedReason)}</span>`:e.locations.some(l=>l.precision!=='Town / area')?'<span class="map-evidence">Includes a broad area marker</span>':''}</div><button class="button small" data-edit-person="${esc(e.person.id)}">${e.locations.length?'Review recorded place':'Add / clarify place'}</button></article>`).join('')||'<p class="muted">No people match. Try another name, country, or place filter.</p>';
  $('#map-more').hidden=list.length<=limit;
  $('#map-more').textContent=`Show more people (${Math.max(0,list.length-limit)} remaining)`;
 }
 function update({fit=true}={}){
  visible=placesFor(currentEntries());
  if(!visible.some(p=>p.id===selectedPlace))selectedPlace='';
  renderLists();if(fit)fitPlaces(visible);drawMarkers();
 }
 for(const id of ['map-search','map-mode','map-country'])$('#'+id).addEventListener(id==='map-search'?'input':'change',()=>{selectedPlace='';limit=30;update();});
 $('#map-place-list').addEventListener('click',event=>{const button=event.target.closest('[data-map-place]');if(button)choosePlace(button.dataset.mapPlace);});
 $('#map-clear').addEventListener('click',()=>{selectedPlace='';limit=30;update();});
 $('#map-fit').addEventListener('click',()=>{selectedPlace='';limit=30;$('#map-search').value='';$('#map-country').value='';$('#map-mode').value='mapped';update();});
 $('#map-more').addEventListener('click',()=>{limit+=30;renderLists();});
 function render(){
  model=buildFamilyMap(getState().people);
  $('#map-stats').innerHTML=`<span><strong>${model.mapped}</strong> people on the map</span><span><strong>${model.places.length}</strong> recorded places</span><span><strong>${model.entries.length-model.mapped}</strong> people need a place</span>`;
  const selectedCountry=$('#map-country').value;
  $('#map-country').innerHTML='<option value="">Every country</option>'+[...new Set(model.places.map(p=>p.country))].sort().map(c=>`<option ${c===selectedCountry?'selected':''}>${esc(c)}</option>`).join('');
  init();requestAnimationFrame(()=>{map.invalidateSize();update();});
 }
 return {render};
}
