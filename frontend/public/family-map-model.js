// Display-only gazetteer. Coordinates represent town/region centers, never homes.
// Only the profile's place field is considered; stories and relatives aren't geocoded.
export const normalizePlace=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ł/g,'l').replace(/Ł/g,'L').toLowerCase();
const town=(id,label,lat,lng,country,aliases,context='')=>({id,label,lat,lng,country,aliases,context,precision:'Town / area'});
const region=(id,label,lat,lng,country,aliases)=>({...town(id,label,lat,lng,country,aliases),precision:'Region only'});
const country=(id,label,lat,lng,aliases)=>({...town(id,label,lat,lng,label,aliases),precision:'Country only'});
export const gazetteer=[
 town('milwaukee','Milwaukee, Wisconsin',43.04,-87.91,'United States',['milwaukee']),
 town('west-allis','West Allis, Wisconsin',43.02,-88.01,'United States',['west allis'],'wisconsin|milwaukee'),
 town('wauwatosa','Wauwatosa, Wisconsin',43.05,-88.01,'United States',['wauwatosa'],'wisconsin'),
 town('glendale','Glendale, Wisconsin',43.14,-87.94,'United States',['glendale'],'wisconsin|milwaukee'),
 town('bayside','Bayside, Wisconsin',43.18,-87.90,'United States',['bayside'],'wisconsin|milwaukee'),
 town('colgate','Colgate, Wisconsin',43.20,-88.25,'United States',['colgate'],'wisconsin|\\bwi\\b'),
 town('darlington','Darlington, Wisconsin',42.68,-90.12,'United States',['darlington'],'wisconsin'),
 town('monroe','Monroe, Wisconsin',42.60,-89.64,'United States',['monroe'],'wisconsin'),
 town('dodgeville','Dodgeville, Wisconsin',42.96,-90.13,'United States',['dodgeville'],'wisconsin'),
 town('shullsburg','Shullsburg, Wisconsin',42.57,-90.23,'United States',['shullsburg'],'wisconsin'),
 town('sheboygan-falls','Sheboygan Falls, Wisconsin',43.73,-87.81,'United States',['sheboygan falls'],'wisconsin'),
 town('sheboygan','Sheboygan, Wisconsin',43.75,-87.72,'United States',['sheboygan'],'wisconsin'),
 town('kaukauna','Kaukauna, Wisconsin',44.28,-88.27,'United States',['kaukauna'],'wisconsin'),
 town('stevens-point','Stevens Point, Wisconsin',44.52,-89.57,'United States',['stevens point'],'wisconsin'),
 town('grafton','Grafton, Wisconsin',43.32,-87.95,'United States',['grafton'],'wisconsin'),
 town('suamico','Suamico, Wisconsin',44.63,-88.04,'United States',['suamico'],'wisconsin'),
 // These township names need county-specific resolution before a town pin is used.
 town('evanston','Evanston, Illinois',42.05,-87.69,'United States',['evanston'],'illinois'),
 town('indianapolis','Indianapolis, Indiana',39.77,-86.16,'United States',['indianapolis'],'indiana'),
 town('ozark','Ozark, Missouri',37.02,-93.21,'United States',['ozark'],'missouri'),
 town('rogers','Rogers, Arkansas',36.33,-94.12,'United States',['rogers'],'arkansas'),
 town('battle-creek','Battle Creek, Michigan',42.32,-85.18,'United States',['battle creek'],'michigan'),
 town('francestown','Francestown, New Hampshire',42.99,-71.81,'United States',['francestown'],'new hampshire'),
 town('brownville','Brownville, New York',44.01,-75.98,'United States',['brownville'],'new york'),
 town('camborne','Camborne, Cornwall',50.21,-5.30,'United Kingdom',['camborne'],'cornwall'),
 town('grez','Grez-Doiceau, Belgium',50.74,4.70,'Belgium',['grez-doiceau'],'belgium'),
 town('egolzwil','Egolzwil, Lucerne, Switzerland',47.185,8.007,'Switzerland',['egolzwil'],'switzerland|luzern|lucerne'),
 town('kirchberg','Kirchberg, St. Gallen, Switzerland',47.40,9.03,'Switzerland',['kirchberg'],'st[. ]+gallen'),
 region('wi','Wisconsin',44.5,-89.5,'United States',['wisconsin','wi']),
 region('il','Illinois',40,-89,'United States',['illinois']),
 region('nh','New Hampshire',43.8,-71.6,'United States',['new hampshire']),
 region('ny','New York (state)',43,-75,'United States',['new york']),
 country('pl','Poland',52,19,['poland']),
 country('de','Germany',51,10,['germany']),
 country('be','Belgium',50.8,4.5,['belgium']),
 country('ch','Switzerland',46.8,8.2,['switzerland']),
 country('lv','Latvia',57,25,['latvia']),
 country('ru','Russia',60,100,['russia']),
 country('mx','Mexico',23.5,-102,['mexico']),
 country('ca','Canada',57,-106,['canada']),
 country('us','United States',39,-98,['united states','usa'])
];
const contains=(text,alias)=>new RegExp('(^|[^a-z])'+alias+'(?=$|[^a-z])').test(text);
export function locatePerson(person){
 const raw=String(person.place||'').trim(),text=normalizePlace(raw);
 const matches=gazetteer.filter(g=>(!g.context||new RegExp(g.context).test(text))&&g.aliases.some(a=>contains(text,a)));
 // Avoid duplicate country/region pins when a more specific point covers that area.
 const locations=matches.filter(g=>{
  if(g.id==='sheboygan'&&text.includes('sheboygan falls'))return false;
  if(g.precision==='Country only')return !matches.some(other=>other.country===g.country&&other.precision!=='Country only');
  if(g.id==='wi')return !matches.some(other=>other.precision==='Town / area'&&other.label.endsWith(', Wisconsin'));
  if(g.id==='il')return !matches.some(other=>other.id==='evanston');
  if(g.id==='nh')return !matches.some(other=>other.id==='francestown');
  if(g.id==='ny')return !matches.some(other=>other.id==='brownville');
  return true;
 });
 const uncertain=/probable|possible|pending|unresolved|under review|genealogy|testimony|conflict|as written|\blikely\b/.test(text)||['Needs research','Compiled genealogy'].includes(person.status);
 return {person,raw,locations,uncertain,unmappedReason:locations.length?'':raw&&text!=='unresolved'?'Location needs review':'Place not recorded'};
}
export function buildFamilyMap(people){
 const entries=people.map(locatePerson),places=new Map();
 for(const entry of entries)for(const location of entry.locations){
  if(!places.has(location.id))places.set(location.id,{...location,entries:[]});
  places.get(location.id).entries.push(entry);
 }
 return {entries,places:[...places.values()].sort((a,b)=>b.entries.length-a.entries.length||a.label.localeCompare(b.label)),mapped:entries.filter(e=>e.locations.length).length};
}
