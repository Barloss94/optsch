// Each numbered rating question has equal weight; a matrix is averaged first.
const extraScales={
 q16:["Ruim onvoldoende","Onvoldoende","Neutraal","Voldoende","Ruim voldoende"],
 q28:["Ruim onvoldoende","Onvoldoende","Neutraal","Voldoende","Ruim voldoende"],
 q23:["Veel minder leuk","Minder leuk","Geen verschil","Leuker","Veel leuker"],
 q50:["Helemaal niet bijzonder","Enigszins bijzonder","Redelijk bijzonder","Bijzonder","Zeer bijzonder"]
};
const preferenceScales=new Set(["q5","q7","q8","q9","q13","q14","q31","q41","q42","q43","q45","q47"]);
const preferenceWeights=[1,3,5,3,1];
export function overviewScores(d,schema){
 const min=d.test?1:5;
 const available=new Map((d.questions||[]).filter(r=>!r.suppressed).map(r=>[r.id,r]));
 const mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
 function score(id,options,weights){
  const r=available.get(id);if(!r?.counts)return null;
  let n=0,sum=0;
  options.forEach((v,i)=>{const count=r.counts.find(c=>c.option===v)?.count||0;n+=count;sum+=(weights?weights[i]:i+1)*count});
  return n>=min?{value:sum/n,count:n}:null;
 }
 const scale=q=>preferenceScales.has(q.id)?q.options.slice(0,5):extraScales[q.id]||((q.options||[]).slice(0,5).length===5&&(q.options||[]).slice(0,5).every((o,i)=>o.startsWith(String(i+1)+" – "))?q.options.slice(0,5):null);
 const parts=schema.sections.map((name,i)=>{
  const candidates=schema.questions.filter(q=>q.section===i&&q.id!=="q62"&&["single","matrix"].includes(q.type)&&scale(q));
  const values=[];
  for(const q of candidates){
   const options=scale(q),weights=preferenceScales.has(q.id)?preferenceWeights:undefined,items=q.type==="matrix"?q.rows.map((_,j)=>score(q.id+"."+j,options,weights)):[score(q.id,options,weights)];
   const valid=items.filter(Boolean);
   if(valid.length)values.push(mean(valid.map(x=>x.value)));
  }
  return {name,index:i,value:mean(values),rated:values.length,total:candidates.length};
 });
 return {parts,ranking:score("q61",Array.from({length:10},(_,i)=>String(i+1))),finale:score("q55",Array.from({length:10},(_,i)=>String(i+1))),website:score("q62",schema.questions.find(q=>q.id==="q62").options.slice(0,5)),future:score("q56",["Zeker niet","Waarschijnlijk niet","Ik twijfel nog","Waarschijnlijk wel","Ja, zeker"])};
}
export const toReportGrade=score=>1+(score-1)*2.25;

export const GROUPS={all:"Alle respondenten",finalists:"Finalisten",nonfinalists:"Niet-finalisten",team:"Team Event-deelnemers",nonteam:"Geen Team Event-deelname"};
export const PAIRS=[["finalists","nonfinalists"],["team","nonteam"]];
// The server supplies a freshly calculated population for the survey season.
export function responseRatio(count,population){return Number.isInteger(count)&&count>=0&&Number.isInteger(population?.eligiblePlayers)&&population.eligiblePlayers>0?count/population.eligiblePlayers*100:null;}
export const METHOD={
 responseReference:"Referentiegroep: unieke spelers met meer dan 10 gespeelde voorrondes in het enquêteseizoen; Team Event telt éénmaal mee per speler. Automatisch berekend uit de Ranking-uitslagen. De verhouding inzendingen / referentiegroep is indicatief: anonimiteit verhindert controle van individuele deelname of dubbele inzendingen. Geen koppeling aan spelersaccounts. Testresultaten zijn uitsluitend simulaties.",
 minimumReal:5,minimumTest:1,section:"Iedere beoordelingsvraag weegt even zwaar; beschikbare rijen van matrices worden eerst gemiddeld. Alleen zichtbare geldige antwoorden worden meegenomen.",
 grade:"1 + (gemiddelde vijfpuntsscore − 1) × 2,25; pas bij weergave afronden op één decimaal.",
 preference:"Voor de 12 voorkeursschalen: [1,3,5,3,1]. De middelste optie is optimaal; oorspronkelijke antwoordverdelingen blijven behouden.",
 exclusions:"Geen mening/niet van toepassing, open antwoorden en nominale keuzes tellen niet mee voor de rapportcijfers. Directe rapportcijfers, websitehouding en deelname-intentie staan apart.",
 parking:"Vervoer, bestuurdersrol en type parkeerlocatie zijn nominale vragen. Parkeertarieven per uur, vaste dagtarieven en maximale dagtarieven worden afzonderlijk geanalyseerd. Gratis parkeren wordt bepaald uit het gekozen tarieftype; een onbekend tarief wordt niet als gratis gerekend. Eventuele totale betaalde bedragen worden apart gerapporteerd en zijn afhankelijk van de parkeerduur. Er wordt geen dagtarief omgerekend naar een uurtarief. Parkeerkosten in EUR en enkele loopafstand in meters of looptijd in minuten zijn optionele metingen. De zoektijd wordt als categorie geanalyseerd, zonder schijnprecies gemiddelde. De gecombineerde loopmeting gebruikt 80 meter per minuut (4,8 km/u) als vaste rekenaanname, niet als gemeten snelheid. Iedere respondent telt eenmaal mee. Oorspronkelijke eenheden blijven behouden; kleine deelgroepen worden afgeschermd. Gemiddelden, medianen en categorieën zijn aggregaten; geen individuele bedragen of afstanden in de export.",
 findings:"Beschrijvende signalen: hoog ≥ 8, laag < 5,5; meerderheid > 50%; verdeeldheid ≥ 25% aan beide zijden; groepsverschil ≥ 1 rapportpunt op dezelfde beschikbare vragen. Geen toetsen op statistische significantie.",
 privacy:"Alleen door de bestaande API vrijgegeven aggregaten; geen gekoppelde inzendingen, identificatoren of tijdstippen. Kleine groepen en vragen worden afgeschermd volgens de API. Open toelichtingen alleen in de groep Alle respondenten en uitsluitend op expliciete keuze in de export.",
 limitations:"Respondenten zijn zelfgeselecteerd. Geen uitspraak over alle spelers of causaliteit. Percentages bij meerkeuze kunnen samen boven 100% liggen. De referentiegroep is bekend, maar individuele geschiktheid en daadwerkelijke uitnodiging zijn niet gecontroleerd; de responsverhouding is indicatief. Afgeschermde resultaten worden niet gereconstrueerd. De scoreweging is een eigen methodologische keuze."
};
const na=v=>/^(Geen mening|Niet van toepassing)/i.test(v);
const round=v=>Math.round(v*1000000)/1000000;
const fmt=v=>v.toLocaleString("nl-NL",{minimumFractionDigits:1,maximumFractionDigits:1});
const pct=(n,d)=>d?Math.round(n/d*100):0;
const minOf=d=>d?.test?1:5;
const visible=d=>!!d&&!d.suppressed&&!d.error;
const reportMap=d=>new Map((visible(d)?d.questions:[]).filter(r=>!r.suppressed).map(r=>[r.id,r]));
function questionScale(q){
 if(preferenceScales.has(q.id))return {options:q.options.slice(0,5),weights:preferenceWeights,preference:true};
 if(extraScales[q.id])return {options:extraScales[q.id],weights:[1,2,3,4,5]};
 if((q.options||[]).slice(0,5).length===5&&q.options.slice(0,5).every((o,i)=>o.startsWith(String(i+1)+" – ")))return {options:q.options.slice(0,5),weights:[1,2,3,4,5]};
 return null;
}
function itemScore(r,scale,min){
 if(!r?.counts||!scale)return null;
 const counts=scale.options.map(o=>r.counts.find(c=>c.option===o)?.count||0);
 const n=counts.reduce((x,y)=>x+y,0);if(n<min)return null;
 const value=counts.reduce((x,y,i)=>x+y*scale.weights[i],0)/n;
 return {value,grade:toReportGrade(value),counts,n};
}
export function ratedItems(d,schema){
 const m=reportMap(d),out=[];
 for(const q of schema.questions){
  if(q.id==="q62"||!["single","matrix"].includes(q.type))continue;
  const scale=questionScale(q);if(!scale)continue;
  const ids=q.type==="matrix"?q.rows.map((label,i)=>({id:q.id+"."+i,label:q.label+" — "+label,short:label})):[{id:q.id,label:q.label,short:q.label}];
  for(const item of ids){const r=m.get(item.id),v=itemScore(r,scale,minOf(d));if(v)out.push({...item,base:q.id,section:q.section,...v,preference:!!scale.preference,options:scale.options});}
 }
 return out;
}
export function buildFindings(d,schema,population=null){
 if(!visible(d))return [];
 const out=[],add=(kind,title,body,evidence={})=>out.push({kind,title,body,evidence});
 const m=reportMap(d),o=overviewScores(d,schema),items=ratedItems(d,schema),parts=o.parts.filter(p=>p.value!==null&&p.index!==9).map(p=>({...p,grade:toReportGrade(p.value)})).sort((a,b)=>b.grade-a.grade);
 if(d.count!==undefined){
  add("context","Omvang van de resultaten",d.count+" "+(d.test?"proefinzending(en)":"inzending(en)")+". Beschrijvende resultaten van respondenten, geen bewezen representativiteit.",{count:d.count});
  if(d.group==="all"){const ratio=responseRatio(d.count,population);if(ratio!==null)add("context",d.test?"Gesimuleerde responsverhouding":"Indicatieve responsverhouding",d.count+" inzendingen tegenover "+population.eligiblePlayers+" spelers met meer dan 10 deelnames: "+fmt(ratio)+"%. "+(d.test?"Dit betreft proefinzendingen, geen werkelijke respons.":"De anonimiteit verhindert controle of iedere inzending van een unieke speler uit de referentiegroep komt."),{count:d.count,reference:population.eligiblePlayers,percent:round(ratio),test:!!d.test});}
 }
 if(parts.length){const hi=parts[0],lo=parts.at(-1),tiesHi=parts.filter(p=>Math.abs(p.grade-hi.grade)<1e-8),tiesLo=parts.filter(p=>Math.abs(p.grade-lo.grade)<1e-8);
 add("positive","Hoogst beoordeelde "+(tiesHi.length>1?"onderdelen":"onderdeel"),tiesHi.map(p=>p.name).join("; ")+" — "+fmt(hi.grade)+"/10. "+tiesHi.map(p=>p.rated+"/"+p.total+" beoordelingsvragen beschikbaar").join("; ")+".",{sections:tiesHi.map(p=>p.index),grade:round(hi.grade)});
 if(parts.length>1&&hi.grade-lo.grade>1e-8)add("attention","Laagst beoordeelde "+(tiesLo.length>1?"onderdelen":"onderdeel"),tiesLo.map(p=>p.name).join("; ")+" — "+fmt(lo.grade)+"/10. Dit is een relatieve rangorde, geen bewijs dat een onderdeel onvoldoende is.",{sections:tiesLo.map(p=>p.index),grade:round(lo.grade)});
 }
 const best=[...items].filter(i=>i.grade>=8).sort((a,b)=>b.grade-a.grade).slice(0,5),worst=[...items].filter(i=>i.grade<5.5).sort((a,b)=>a.grade-b.grade).slice(0,5);
 for(const i of best)add("positive","Sterk beoordeeld",schema.sections[i.section]+": "+i.label+" — "+fmt(i.grade)+"/10 (n="+i.n+").",{id:i.id,n:i.n,grade:round(i.grade)});
 for(const i of worst)add("attention","Verbeterpunt",schema.sections[i.section]+": "+i.label+" — "+fmt(i.grade)+"/10 (n="+i.n+").",{id:i.id,n:i.n,grade:round(i.grade)});
 for(const i of items){
  const left=i.counts[0]+i.counts[1],right=i.counts[3]+i.counts[4],middle=i.counts[2];
  if(i.preference){
   if(middle/i.n>0.5)add("positive","Meerderheid vindt de balans goed",i.label+" "+middle+"/"+i.n+" ("+pct(middle,i.n)+"%) kiest ‘"+i.options[2]+"’. ",{id:i.id,n:i.n,count:middle});
   else if(left/i.n>0.5||right/i.n>0.5){const side=left>right?0:3,n=left>right?left:right;add("attention","Meerderheid wil aanpassing",i.label+" "+n+"/"+i.n+" ("+pct(n,i.n)+"%) kiest ‘"+i.options[side]+"’ of ‘"+i.options[side+1]+"’. ",{id:i.id,n:i.n,count:n});}
  }
  if(left/i.n>=0.25&&right/i.n>=0.25)add("divided","Verdeelde meningen",i.label+" "+pct(left,i.n)+"% aan de lage kant en "+pct(right,i.n)+"% aan de hoge kant (n="+i.n+"). Bij een voorkeursschaal zijn dit tegengestelde richtingen.",{id:i.id,n:i.n,left,right});
 }
 function share(id,options,title,kind="context",qualifier=""){
  const r=m.get(id);if(!r?.counts)return;
  const q=schema.questions.find(q=>q.id===id);const valid=r.counts.filter(c=>!na(c.option));const n=q.type==="multi"?r.count-(r.counts.find(c=>na(c.option))?.count||0):valid.reduce((sum,c)=>sum+c.count,0);
  if(n<minOf(d))return;const selected=valid.filter(c=>options.includes(c.option));const count=selected.reduce((sum,c)=>sum+c.count,0);
  // Only combine options for single-choice questions (or a single multi-choice option).
  if(q.type==="multi"&&selected.length!==1)return;
  add(kind,title,count+" van "+n+" ("+pct(count,n)+"%) "+qualifier,{id,n,count,percent:pct(count,n)});
 }
 for(const [option,title] of [["Auto","Met de auto naar de finale"],["Fiets","Met de fiets naar de finale"],["Openbaar vervoer","Met het openbaar vervoer naar de finale"],["Lopend","Lopend naar de finale"],["Anders","Ander vervoer naar de finale"]])share("q67",[option],title,"context","kwam met dit vervoermiddel naar de finale.");
 share("q68",["Ik was zelf de bestuurder"],"Zelf gereden","context","van de respondenten die met de auto kwamen, was zelf bestuurder.");
 for(const option of ["Parkeergarage","Parkeerplaats","P+R","Straatparkeren","Anders"])share("q71",[option],"Type parkeerlocatie: "+option,"context","van de bestuurders met een ingevuld type koos deze parkeerlocatie.");
 const tariff=m.get("q76");if(tariff?.counts){
  const n=tariff.counts.filter(c=>c.option!=="Weet ik niet meer").reduce((sum,c)=>sum+c.count,0);
  if(n>=minOf(d)){const free=tariff.counts.find(c=>c.option==="Gratis parkeren")?.count||0;add("context","Gratis parkeren",free+" van "+n+" ("+pct(free,n)+"%) van de bestuurders die het tarieftype kennen, parkeerde gratis.",{id:"q76",n,free,percent:pct(free,n)});}
 }
 for(const [id,title,unit] of [["q77","Parkeertarief per uur"," per uur"],["q78","Vast parkeertarief per dag"," per dag"],["q79","Maximaal parkeertarief per dag"," per dag"],["q70","Totaal betaalde parkeerkosten (apart)",""]]){
  const r=m.get(id);if(r?.type!=="currency"||r.count<minOf(d)||!Number.isFinite(r.average)||!Number.isFinite(r.median))continue;
  const eur=v=>v.toLocaleString("nl-NL",{style:"currency",currency:"EUR"});
  add("context",title,"Gemiddeld "+eur(r.average)+unit+", mediaan "+eur(r.median)+unit+" (n="+r.count+"). "+(id==="q70"?"Alleen beschikbare totale bedragen; de parkeerduur kan verschillen.":"Uitsluitend bestuurders die dit tarief hebben opgegeven."),{id,n:r.count,averageEUR:r.average,medianEUR:r.median,unit:r.unit});
 }
 const walk=m.get("q72");if(walk?.type==="distance"&&walk.count>=minOf(d)&&Number.isFinite(walk.average)&&Number.isFinite(walk.median)){
  add("context","Loopafstand vanaf parkeerlocatie","Gemiddeld "+fmt(walk.average)+" meter, mediaan "+fmt(walk.median)+" meter enkele reis (n="+walk.count+").",{id:"q72",n:walk.count,averageMeters:walk.average,medianMeters:walk.median});
 }
 const search=m.get("q73");if(search?.counts){const known=search.counts.filter(c=>c.option!=="Weet ik niet meer"),n=known.reduce((sum,c)=>sum+c.count,0),long=known.filter(c=>["10 – 15 minuten","15 minuten of langer"].includes(c.option)).reduce((sum,c)=>sum+c.count,0);if(n>=minOf(d))add("context","Zoektijd naar parkeerplek",long+" van "+n+" ("+pct(long,n)+"%) van de bestuurders die de zoektijd nog weten, zocht minstens 10 minuten.",{id:"q73",n,count:long,percent:pct(long,n)});}
 const minutes=m.get("q75");if(minutes?.type==="duration"&&minutes.count>=minOf(d)&&Number.isFinite(minutes.average)&&Number.isFinite(minutes.median)){add("context","Opgegeven looptijd","Gemiddeld "+fmt(minutes.average)+" minuten, mediaan "+fmt(minutes.median)+" minuten enkele reis (n="+minutes.count+").",{id:"q75",n:minutes.count,averageMinutes:minutes.average,medianMinutes:minutes.median});}
 const combined=m.get("qwalkCombined");if(combined?.estimated&&combined.count>=minOf(d)&&Number.isFinite(combined.average)&&Number.isFinite(combined.averageMinutes)){add("context","Gecombineerde geschatte loopafstand en looptijd","Gemiddeld "+fmt(combined.average)+" meter / "+fmt(combined.averageMinutes)+" minuten; mediaan "+fmt(combined.median)+" meter / "+fmt(combined.medianMinutes)+" minuten enkele reis (n="+combined.count+"). Rekenaanname: 80 m/min (4,8 km/u); geen werkelijk gemeten loopsnelheid.",{id:"qwalkCombined",n:combined.count,averageMeters:combined.average,medianMeters:combined.median,averageMinutes:combined.averageMinutes,medianMinutes:combined.medianMinutes,metersPerMinute:combined.metersPerMinute});}
 share("q2",["Sterk toegenomen","Enigszins toegenomen"],"Motivatie tijdens seizoen","context","geeft aan dat de motivatie is toegenomen.");
 share("q2",["Enigszins afgenomen","Sterk afgenomen"],"Afgenomen motivatie","attention","geeft aan dat de motivatie is afgenomen.");
 share("q62",schema.questions.find(q=>q.id==="q62").options.slice(3,5),"Draagvlak voor centrale website","context","beoordeelt het websiteconcept positief of zeer positief.");
 share("q63",schema.questions.find(q=>q.id==="q63").options.slice(1,3),"Voorkeur website én WhatsApp","context","kiest een website als centrale plek met WhatsApp-meldingen.");
 share("q66",["Waarschijnlijk","Zeer waarschijnlijk"],"Verwacht websitegebruik","context","acht het waarschijnlijk of zeer waarschijnlijk de website zelf te raadplegen.");
 share("q56",["Ja, zeker","Waarschijnlijk wel"],"Deelname-intentie 2027","context","is zeker of waarschijnlijk van plan opnieuw deel te nemen. Dit is geen voorspelling van werkelijke deelname.");
 share("q56",["Ik twijfel nog","Waarschijnlijk niet","Zeker niet"],"Twijfel over deelname 2027","attention","twijfelt of is waarschijnlijk/zeker niet van plan opnieuw deel te nemen.");
 share("q38",["Ja, zeker","Waarschijnlijk wel"],"Draagvlak voor dezelfde finalelocatie","context","wil zeker of waarschijnlijk opnieuw op dezelfde locatie spelen.");
 share("q24",["Ja, meerdere keren per seizoen","Ja, één keer per seizoen is voldoende"],"Interesse in toekomstig Team Event","context","wil opnieuw een Team Event.");
 for(const [id,title,exclude] of [["q3","Belangrijkste motivatie",["Anders"]],["q4","Meest genoemde deelnamebelemmering",["Anders","Ik neem al zo vaak deel als ik wil"]],["q57","Meest genoemd verbetergebied",["Anders","Geen verbeterpunten"]],["q64","Meest gewenste website-informatie",["Anders","Geen behoefte aan een website"]],["q65","Meest gewenste WhatsApp-informatie",["Anders","Geen WhatsApp-berichten nodig"]]]){
  const r=m.get(id);if(!r?.counts)continue;const best=r.counts.filter(c=>!na(c.option)&&!exclude.includes(c.option)&&c.count>0).sort((a,b)=>b.count-a.count);
  if(best.length){const top=best.filter(c=>c.count===best[0].count);for(const opt of top.slice(0,3))share(id,[opt.option],title,"context","selecteert ‘"+opt.option+"’ (meerdere keuzes mogelijk).");}
 }
 return out;
}
export function buildComparisons(reports,schema){
 return PAIRS.map(([a,b])=>{
  const A=reports[a],B=reports[b];
  if(!visible(A)||!visible(B))return {a,b,available:false,reason:"Onvoldoende vrijgegeven resultaten of groepsgegevens niet beschikbaar."};
  const aa=ratedItems(A,schema),bb=new Map(ratedItems(B,schema).map(x=>[x.id,x]));
  const common=aa.filter(x=>bb.has(x.id)).map(x=>{const y=bb.get(x.id);return {id:x.id,base:x.base,section:x.section,label:x.label,a:round(x.grade),b:round(y.grade),nA:x.n,nB:y.n,difference:round(x.grade-y.grade)}});
  const sections=[];
  for(let i=0;i<schema.sections.length;i++){
   const rows=common.filter(x=>x.section===i),ids=[...new Set(rows.map(x=>x.base))];if(!ids.length)continue;
   const avg=(arr,key)=>arr.reduce((s,x)=>s+x[key],0)/arr.length;
   const left=ids.map(id=>({v:avg(rows.filter(x=>x.base===id),"a")})),right=ids.map(id=>({v:avg(rows.filter(x=>x.base===id),"b")}));
   const x=avg(left,"v"),y=avg(right,"v");
   sections.push({section:i,label:schema.sections[i],a:round(x),b:round(y),difference:round(x-y),questions:ids.length,items:rows.length});
  }
  return {a,b,available:true,nA:A.count,nB:B.count,sections,items:common.sort((x,y)=>Math.abs(y.difference)-Math.abs(x.difference)),signals:sections.filter(s=>Math.abs(s.difference)>=1).sort((x,y)=>Math.abs(y.difference)-Math.abs(x.difference))};
 });
}
export function makeAnalysisExport(reports,schema,includeComments,mode,population=null){
 const groups={};for(const [key,d] of Object.entries(reports)){
  if(!visible(d)){groups[key]={available:false,reason:d?.error||"Afgeschermd of niet beschikbaar"};continue;}
  groups[key]={available:true,count:d.count,test:d.test,overview:overviewScores(d,schema),items:ratedItems(d,schema),findings:buildFindings(d,schema,population),questions:d.questions.map(q=>{if(q.suppressed)return {id:q.id,label:q.label,section:q.section,type:q.type,suppressed:true};if(q.type==="text"){const {comments,...rest}=q;return {...rest,...(includeComments&&key==="all"?{comments:comments||[]}:{commentsExcluded:true})};}return q;})};
 }
 return {format:"OPTSCH Ranking evaluatie analyse 2026",version:3,mode,population,response:visible(reports.all)&&responseRatio(reports.all.count,population)!==null?{count:reports.all.count,reference:population.eligiblePlayers,percent:responseRatio(reports.all.count,population),test:mode==="test-results",indicative:true}:null,commentsIncluded:!!includeComments,method:METHOD,questionnaire:schema,groups,comparisons:buildComparisons(reports,schema)};
}
export function exportRows(data){
 const rows=[["Type","Groep","Onderdeel","Vraag-ID","Vraag / onderwerp","Antwoord / toelichting","Aantal","Score / 10","Overige informatie"]];
 const add=(...r)=>rows.push(r);
 add("Referentiegroep","Alle respondenten","","","Unieke spelers met meer dan 10 deelnames","",data.population?.eligiblePlayers??"","",JSON.stringify(data.population));
 if(data.response)add("Respons","Alle respondenten","","",data.response.test?"Gesimuleerde responsverhouding":"Indicatieve responsverhouding",round(data.response.percent)+"%",data.response.count,"","Referentie: "+data.response.reference+"; geen individuele controle");
 for(const [k,v] of Object.entries(data.method))add("Methodiek","","","",k,typeof v==="string"?v:JSON.stringify(v),"","","");
 for(const q of data.questionnaire.questions){
  const section=data.questionnaire.sections[q.section];
  add("Vragenlijst","",section,q.id,q.label,"","","",JSON.stringify({type:q.type,info:q.info||"",options:q.options||[],rows:q.rows||[],gate:q.gate||null,max:q.max||null,exclusive:q.exclusive||[]}));
  for(const f of q.follow||[])add("Vervolgvraag","",section,f.id,f.label,"","","",JSON.stringify({parent:q.id,values:f.values}));
 }
 for(const [g,d] of Object.entries(data.groups)){
  const group=GROUPS[g]||g;if(!d.available){add("Groep",group,"","","Afgeschermd","","","",d.reason);continue;}
  add("Groep",group,"","","Aantal respondenten","",d.count,"",data.mode);
  for(const part of d.overview.parts)if(part.value!==null)add("Onderdeel",group,part.name,"","Algemene beoordeling","","",round(toReportGrade(part.value)),part.rated+"/"+part.total+" vragen");
  for(const [id,title,value,max] of [["q61","Ranking-seizoen",d.overview.ranking,10],["q55","Ranking Finale",d.overview.finale,10],["q62","Websitehouding",d.overview.website,5],["q56","Deelname-intentie",d.overview.future,5]])if(value)add("Algemeen",group,"",id,title,"",value.count,max===10?round(value.value):"",max===5?round(value.value)+" / 5":"Rechtstreeks rapportcijfer");
  const items=new Map(d.items.map(x=>[x.id,x]));for(const q of d.questions){const section=data.questionnaire.sections[q.section],score=items.get(q.id);
   if(q.suppressed){add("Vraag",group,section,q.id,q.label,"","","","Afgeschermd");continue;}
   if(q.type==="text"){add("Open vraag",group,section,q.id,q.label,"",q.count,"",q.commentsExcluded?"Toelichtingen niet geëxporteerd":"Losse toelichtingen");for(const t of q.comments||[])add("Toelichting",group,section,q.id,q.label,t,"","","Niet gekoppeld");}
   else {if(["currency","distance","duration"].includes(q.type)){add("Meting",group,section,q.id,q.label,"Gemiddelde",q.count,"",q.unit+": "+q.average);add("Meting",group,section,q.id,q.label,"Mediaan",q.count,"",q.unit+": "+q.median);if(q.estimated){add("Meting",group,section,q.id,q.label,"Geschatte gemiddelde looptijd",q.count,"","min: "+q.averageMinutes+"; "+q.metersPerMinute+" m/min");add("Meting",group,section,q.id,q.label,"Geschatte mediane looptijd",q.count,"","min: "+q.medianMinutes+"; "+q.metersPerMinute+" m/min");}}
    for(const c of q.counts||[])add("Antwoord",group,section,q.id,q.label,c.option,c.count,score?round(score.grade):"","Aantal antwoorden: "+q.count);}
  }
  for(const f of d.findings)add("Conclusie",group,"",f.evidence.id||"",f.title,f.body,"","",f.kind);
 }
 for(const p of data.comparisons){const g=GROUPS[p.a]+" / "+GROUPS[p.b];if(!p.available){add("Vergelijking",g,"","","Afgeschermd","","","",p.reason);continue;}for(const x of p.sections)add("Vergelijking onderdeel",g,x.label,"",x.label,"",x.questions,x.difference,"A="+x.a+"; B="+x.b+"; verschil A−B; gelijke beschikbare vragen");for(const x of p.items)add("Vergelijking vraag",g,data.questionnaire.sections[x.section],x.id,x.label,"","",x.difference,"A="+x.a+" (n="+x.nA+"); B="+x.b+" (n="+x.nB+")");}
 return rows;
}
