import {overviewScores,toReportGrade,GROUPS,METHOD,buildFindings,buildComparisons,makeAnalysisExport,exportRows,responseRatio} from "./analyse.js?v=7";
import {createClient} from "https://esm.sh/@supabase/supabase-js@2.108.1";
const ROOT="https://lnlaqrljtwrxtfsyotnn.supabase.co",API=ROOT+"/functions/v1/ranking-evaluation";
const client=createClient(ROOT,"sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI",{auth:{detectSessionInUrl:false}});
const $=id=>document.getElementById(id);
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e};
let phase="draft", mode="results", report=null, schema, serial=0, firstLoad=true, reports={}, tab="overview", population=null;
function message(t,err=false){$("status").textContent=t;$("status").classList.toggle("error",err)}
async function call(action,options={},group){const {data:{session}}=await client.auth.getSession();if(!session)throw Error("Log eerst in.");const url=API+"?action="+encodeURIComponent(action)+(group?"&group="+encodeURIComponent(group):"");const r=await fetch(url,{...options,credentials:"omit",referrerPolicy:"no-referrer",headers:{Authorization:"Bearer "+session.access_token,...(options.headers||{})}});const d=await r.json();if(!r.ok)throw Error(d.error||"Verwerking mislukt.");return d}
function resetReport(){reports={};$("analysisExport").disabled=true;$("jsonExport").disabled=true;$("conclusions").replaceChildren(el("p","small","Nog geen vrijgegeven resultaten."));$("comparisons").replaceChildren(el("p","small","Nog geen vrijgegeven groepsresultaten."));report=null;$("csv").disabled=true;$("report").replaceChildren();$("reportInfo").textContent="";const host=$("overview");host.replaceChildren();if(schema)renderOverview({questions:[],test:mode==="test-results"});else host.hidden=true;}
function renderResponseStatus(d){
 population=d.population??null;
 const n=population?.eligiblePlayers,real=responseRatio(d.count,population),test=responseRatio(d.test_count,population);
 $("population").textContent=n==null?"—":String(n);
 $("populationNote").textContent="Referentie: unieke spelers met meer dan 10 gespeelde Ranking-voorrondes in "+(population?.season??d.survey_year??"het enquêteseizoen")+". Het Team Event telt éénmaal mee per speler. De enquête is anoniem; individuele geschiktheid en dubbele inzendingen zijn niet controleerbaar. De verhouding is indicatief."+(n==null?" Referentie momenteel niet beschikbaar.":n===0?" Nog geen spelers boven de deelnamegrens.":"");
 $("responseRatio").textContent=real===null?"—":fmt(real)+"%";
 $("responseCount").textContent=d.count+" / "+(n??"—")+" inzendingen";
 $("responseProgress").style.width=(real===null?0:Math.min(100,real))+"%";
 $("testRatio").textContent=test===null?"—":fmt(test)+"%";
 $("testResponseCount").textContent=d.test_count+" / "+(n??"—")+" · uitsluitend simulatie";
}
async function status(){const d=await call("admin-status");phase=d.phase;$("phase").textContent={draft:"Concept",open:"Geopend",closed:"Gesloten"}[phase]||phase;$("count").textContent=d.count;$("tests").textContent=d.test_count;renderResponseStatus(d);$("open").hidden=phase!=="draft";$("close").hidden=phase!=="open";$("phaseInfo").textContent=phase==="draft"?"De enquête is nog gesloten voor spelers. Test eerst de vragenlijst.":phase==="open"?"Spelers kunnen de enquête invullen. De inhoudelijke resultaten blijven afgeschermd.":"De enquête is definitief gesloten. De resultaten kunnen nu worden bekeken.";$("login").hidden=true;$("dash").hidden=false;}
async function load(){const seq=++serial;resetReport();$("real").classList.toggle("secondary",mode!=="results");$("test").classList.toggle("secondary",mode!=="test-results");$("clear").hidden=mode!=="test-results";if(mode==="results"&&phase!=="closed"){$("reportInfo").textContent="Echte resultaten zijn pas beschikbaar na definitieve sluiting.";return}try{const selected=$("group").value;const d=await call(mode,{},selected);if(seq!==serial)return;report=d;reports[selected]=d;if(d.suppressed){$("reportInfo").textContent="Onvoldoende respondenten in deze groep of de vergelijkingsgroep. Resultaten afgeschermd.";await loadGroups(seq,selected);return}$("reportInfo").textContent=d.count+" respondenten · "+(d.test?"Proefresultaten":"Echte resultaten")+" · losse antwoorden per vraag";$("csv").disabled=false;render(d);renderConclusions(d);await loadGroups(seq,selected)}catch(e){if(seq===serial){$("reportInfo").textContent="Resultaten konden niet worden geladen: "+e.message;message(e.message,true)}}}
function render(d){
 renderOverview(d);
 const host=$("report");host.replaceChildren();
 const groups=new Map();
 for(const q of d.questions||[]){if(!groups.has(q.section))groups.set(q.section,[]);groups.get(q.section).push(q);}
 if(!groups.size){host.append(el("p","small","Geen vrijgegeven vraagresultaten."));return;}
 const toolbar=el("div","toolbar report-controls"),openAll=el("button","secondary","Alles uitklappen"),closeAll=el("button","secondary","Alles inklappen");
 openAll.type=closeAll.type="button";toolbar.append(openAll,closeAll);host.append(toolbar);
 const panels=[];
 for(const [index,questions] of [...groups.entries()].sort((a,b)=>a[0]-b[0])){
  const category=el("details","report-category"),summary=el("summary","report-category-summary"),heading=el("span","report-category-title",schema.sections[index]||"Onderdeel "+(index+1)),count=el("span","report-category-count",questions.length+" resultaatregels");
  const content=el("div","report-category-body");summary.append(heading,count);category.append(summary,content);panels.push(category);
  for(const q of questions){
   const section=el("section","question");section.append(el("h3","",q.label));
   if(q.suppressed){section.append(el("p","small","Te weinig antwoorden om dit resultaat te tonen."));content.append(section);continue;}
   section.append(el("p","small",q.count+" antwoorden"+(!["currency","distance","duration"].includes(q.type)&&q.average!==null&&q.average!==undefined?" · gemiddeld "+q.average.toLocaleString("nl-NL"):"")));
   if(["currency","distance","duration"].includes(q.type)){const format=v=>q.type==="currency"?v.toLocaleString("nl-NL",{style:"currency",currency:"EUR"})+(q.unit==="EUR/uur"?" / uur":q.unit==="EUR/dag"?" / dag":""):v.toLocaleString("nl-NL",{maximumFractionDigits:1})+(q.type==="duration"?" min":" m");section.append(el("p","notice","Gemiddeld: "+format(q.average)+" · Mediaan: "+format(q.median)));}
   if(q.id==="qwalkCombined"){section.append(el("p","small","Geschatte looptijd: gemiddeld "+q.averageMinutes.toLocaleString("nl-NL")+" min · mediaan "+q.medianMinutes.toLocaleString("nl-NL")+" min. Rekenaanname: "+q.metersPerMinute+" meter per minuut (4,8 km/u). Oorspronkelijke antwoorden worden niet gewijzigd."));}
   if(q.type==="text"){
    const details=el("details"),sum=el("summary","","Toelichtingen bekijken");details.append(sum);for(const v of q.comments||[])details.append(el("p","comment",v));section.append(details);
   }else{
    for(const c of q.counts||[]){const row=el("div","bar-row"),n=c.count;row.append(el("span","",c.option),el("strong","",String(n)));const bar=el("div","bar"),fill=el("span");fill.style.width=(q.count?Math.min(100,n/q.count*100):0)+"%";bar.append(fill);row.append(bar);section.append(row);}
   }
   content.append(section);
  }
  host.append(category);
 }
 const sync=()=>{openAll.disabled=panels.every(p=>p.open);closeAll.disabled=panels.every(p=>!p.open);};
 openAll.onclick=()=>{for(const p of panels)p.open=true;sync();};
 closeAll.onclick=()=>{for(const p of panels)p.open=false;sync();};
 for(const p of panels)p.addEventListener("toggle",sync);
 sync();
}
function renderOverview(d){
 const data=overviewScores(d,schema),host=$("overview");host.replaceChildren();host.hidden=false;
 const top=el("div","metrics overview-metrics");
 for(const [name,r,max] of [["Ranking-seizoen",data.ranking,10],["Ranking Finale",data.finale,10],["Houding tegenover website",data.website,5]]){
  const metric=el("div","metric");metric.append(el("span","small",name),el("strong","",r?r.value.toLocaleString("nl-NL",{minimumFractionDigits:1,maximumFractionDigits:1})+" / "+max:"—"),el("span","small",r?r.count+" geldige beoordelingen":"Onvoldoende beoordelingen"));top.append(metric);
 }
 host.append(el("h3","","Algemene beoordeling per onderdeel"),el("p","small",d.test?"Proefresultaten · alleen testinzendingen":"Echte resultaten · alleen zichtbaar na definitieve sluiting"),top);
 const grid=el("div","overview-grid");
 for(const part of data.parts){
  const card=el("div","overview-card");card.append(el("h3","",part.name));
  if(part.index===9){
   const r=data.future;card.append(el("strong","overview-score",r?r.value.toLocaleString("nl-NL",{minimumFractionDigits:1,maximumFractionDigits:1})+" / 5":"—"),el("p","small","Deelname-intentie 2027 · geen tevredenheidsscore"));if(r)card.append(el("p","small",r.count+" geldige antwoorden"));
  }else if(part.value===null){card.append(el("strong","overview-score","—"),el("p","small","Onvoldoende geldige beoordelingen"))}
  else{
   card.append(el("strong","overview-score",toReportGrade(part.value).toLocaleString("nl-NL",{minimumFractionDigits:1,maximumFractionDigits:1})+" / 10"));
   const bar=el("div","overview-bar"),fill=el("span");fill.style.width=toReportGrade(part.value)/10*100+"%";bar.append(fill);card.append(bar,el("p","small",part.rated+" van "+part.total+" beoordelingsvragen beschikbaar"));
  }
  grid.append(card);
 }
 host.append(grid,el("p","small overview-note","De score per onderdeel is het gemiddelde van de vergelijkbare beoordelingsvragen (1–5), lineair omgerekend naar een rapportcijfer van 1–10: 1 + (gemiddelde − 1) × 2,25. Pas bij weergave wordt afgerond op één decimaal. Matrices tellen als één vraag. Bij voorkeursschalen telt precies goed (of de balans is goed) als 5, iets te veel/weinig als 3 en veel te veel/weinig als 1; dit geldt ook voor vergelijkbare schalen zoals te kort/te lang en te snel/te langzaam. Geen mening en open antwoorden tellen niet mee. De oorspronkelijke antwoordverdelingen blijven zichtbaar. De rechtstreeks gegeven rapportcijfers (1–10) blijven ongewijzigd. Websitehouding en deelname-intentie worden afzonderlijk weergegeven op hun oorspronkelijke schaal van 1–5. Alleen resultaten die volgens de bestaande privacygrenzen zichtbaar zijn, worden gebruikt."));
}

const fmt=n=>n.toLocaleString("nl-NL",{minimumFractionDigits:1,maximumFractionDigits:1});
function setTab(name){
 tab=name;document.querySelectorAll("[data-result-tab]").forEach(b=>{const active=b.dataset.resultTab===name;b.setAttribute("aria-selected",String(active));b.tabIndex=active?0:-1;});
 document.querySelectorAll("[data-result-panel]").forEach(p=>p.hidden=p.dataset.resultPanel!==name);
}
const tabButtons=[...document.querySelectorAll("[data-result-tab]")];
for(const b of tabButtons){b.onclick=()=>setTab(b.dataset.resultTab);b.onkeydown=e=>{const i=tabButtons.indexOf(b);let j;if(e.key==="ArrowRight")j=(i+1)%tabButtons.length;else if(e.key==="ArrowLeft")j=(i+tabButtons.length-1)%tabButtons.length;else if(e.key==="Home")j=0;else if(e.key==="End")j=tabButtons.length-1;else return;e.preventDefault();tabButtons[j].click();tabButtons[j].focus();};}
function renderConclusions(d){
 const host=$("conclusions");host.replaceChildren();
 const findings=buildFindings(d,schema,population);if(!findings.length){host.append(el("p","small","Nog geen vrijgegeven resultaten."));return;}
 host.append(el("h3","","Automatische conclusies"),el("p","small","Beschrijvende signalen voor "+(GROUPS[d.group]||"de gekozen groep")+". "+(d.test?"Dit zijn uitsluitend proefresultaten. ":"")+"Geen AI, causaliteitsclaims of significantietoetsen."));
 const labels={positive:"Sterke punten",attention:"Aandachtspunten",divided:"Verdeelde meningen",context:"Overige bevindingen"};
 for(const kind of ["positive","attention","divided","context"]){const list=findings.filter(f=>f.kind===kind);if(!list.length)continue;host.append(el("h3","report-heading",labels[kind]));for(const f of list){const card=el("article","finding "+kind);card.append(el("h3","",f.title),el("p","",f.body));host.append(card);}}
 const note=el("details");note.append(el("summary","","Hoe worden deze conclusies bepaald?"),el("p","small",METHOD.findings),el("p","small",METHOD.limitations));host.append(note);
}
async function loadGroups(seq,selected){
 const currentMode=mode;const other=Object.keys(GROUPS).filter(g=>g!==selected);
 $("comparisons").replaceChildren(el("p","small","Groepsresultaten laden…"));
 const results=await Promise.all(other.map(async group=>{try{return [group,await call(currentMode,{},group)]}catch(e){return [group,{error:"Groepsresultaten niet beschikbaar."}]}}));
 if(seq!==serial)return;
 for(const [group,d] of results)reports[group]=d;
 renderComparisons();
 const selectedReport=reports[selected];
 if(selectedReport&&!selectedReport.suppressed&&!selectedReport.error){
  const host=$("conclusions"),pairs=buildComparisons(reports,schema),signals=pairs.flatMap(p=>(p.signals||[]).map(x=>({...x,pair:p})));
  host.append(el("h3","report-heading","Opvallende groepsverschillen"),el("p","small","Vergelijking over alle vrijgegeven groepen, onafhankelijk van de gekozen spelersgroep. Alleen dezelfde beschikbare beoordelingsvragen worden vergeleken."));
  if(!signals.length)host.append(el("p","small",pairs.some(p=>p.available&&p.sections.length)?"Geen beschikbaar groepsverschil van minstens één rapportpunt.":"Onvoldoende vergelijkbare groepsgegevens."));
  else for(const x of signals.sort((a,b)=>Math.abs(b.difference)-Math.abs(a.difference)).slice(0,5)){
   const card=el("article","finding divided");card.append(el("h3","",x.label),el("p","",(x.difference>0?GROUPS[x.pair.a]:GROUPS[x.pair.b])+" scoort "+fmt(Math.abs(x.difference))+" rapportpunt(en) hoger dan "+(x.difference>0?GROUPS[x.pair.b]:GROUPS[x.pair.a])+" op "+x.questions+" gemeenschappelijke vragen. Dit is een beschrijvend verschil, geen bewijs van statistische significantie."));host.append(card);
  }
 }
 const any=Object.values(reports).some(d=>d&&!d.suppressed&&!d.error);
 $("analysisExport").disabled=!any;$("jsonExport").disabled=!any;
}
function comparisonTable(rows,questions=false){
 const wrap=el("div","comparison-scroll"),table=el("table","comparison-table"),thead=el("thead"),tr=el("tr");
 for(const name of ["Onderwerp","Groep A","Groep B","Verschil A−B"])tr.append(el("th","",name));thead.append(tr);table.append(thead);const body=el("tbody");
 for(const x of rows){const row=el("tr");const left=fmt(x.a)+(questions?" (n="+x.nA+")":""),right=fmt(x.b)+(questions?" (n="+x.nB+")":"");row.append(el("td","",x.label+(questions?"":" · "+x.questions+" vragen")),el("td","",left),el("td","",right),el("td",Math.abs(x.difference)>=1?"comparison-signal":"",(x.difference>0?"+":"")+fmt(x.difference)));body.append(row);}
 table.append(body);wrap.append(table);return wrap;
}
function renderComparisons(){
 const host=$("comparisons");host.replaceChildren(el("h3","","Groepsvergelijkingen"),el("p","small","Deze vergelijking gebruikt uitsluitend dezelfde vrijgegeven beoordelingsvragen in beide groepen. Verschillen zijn beschrijvend; niet automatisch statistisch significant. "+(mode==="test-results"?"Proefresultaten.":"")));
 for(const pair of buildComparisons(reports,schema)){
  const card=el("section","question");card.append(el("h3","",GROUPS[pair.a]+" tegenover "+GROUPS[pair.b]));
  if(!pair.available){card.append(el("p","small",pair.reason));host.append(card);continue;}
  card.append(el("p","small","Groep A: "+GROUPS[pair.a]+" (n="+pair.nA+") · Groep B: "+GROUPS[pair.b]+" (n="+pair.nB+")"));
  if(!pair.sections.length)card.append(el("p","small","Geen vergelijkbare vrijgegeven beoordelingsvragen."));
  else{if(pair.signals.length)for(const x of pair.signals)card.append(el("p","notice",x.label+": "+(x.difference>0?GROUPS[pair.a]:GROUPS[pair.b])+" scoort "+fmt(Math.abs(x.difference))+" rapportpunt(en) hoger, op "+x.questions+" gemeenschappelijke vragen."));else card.append(el("p","small","Geen onderdeel met een verschil van minstens 1 rapportpunt."));
   card.append(comparisonTable(pair.sections));const details=el("details");details.append(el("summary","","Vergelijk alle beschikbare vragen"),comparisonTable(pair.items,true));card.append(details);
  }host.append(card);
 }
}
function downloadText(content,filename,type){const url=URL.createObjectURL(new Blob([content],{type})),a=el("a");a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function exportData(format){
 if(!Object.values(reports).some(d=>d&&!d.error&&!d.suppressed))return;
 const withText=$("includeComments").checked;
 if(withText&&!confirm("Open antwoorden kunnen herkenbare details bevatten. Controleer het bestand vóór je het deelt of uploadt. Doorgaan met toelichtingen?"))return;
 const d=makeAnalysisExport(reports,schema,withText,mode,population);
 const filename="OPTSCH_Ranking_Analyse_2026_"+(mode==="test-results"?"TEST":"DEFINITIEF");
 if(format==="json")downloadText(JSON.stringify(d,null,2),filename+".json","application/json;charset=utf-8");
 else downloadText("\ufeff"+exportRows(d).map(row=>row.map(csvCell).join(";")).join("\r\n"),filename+".csv","text/csv;charset=utf-8");
}
$("analysisExport").onclick=()=>exportData("csv");$("jsonExport").onclick=()=>exportData("json");
async function enter(){schema??=await fetch("./vragen.json",{cache:"no-cache"}).then(r=>{if(!r.ok)throw Error("Vragenlijst niet gevonden.");return r.json()});await status();if(firstLoad){firstLoad=false;if(phase==="draft")mode="test-results"}message("");await load()}
$("loginForm").onsubmit=async e=>{e.preventDefault();$("loginButton").disabled=true;try{message("Bezig met inloggen…");const {error}=await client.auth.signInWithPassword({email:$("email").value,password:$("password").value});if(error)throw error;$("password").value="";await enter()}catch(err){message(err.message,true)}finally{$("loginButton").disabled=false}};
$("refresh").onclick=()=>enter().catch(e=>message(e.message,true));
$("real").onclick=()=>{mode="results";load()};$("test").onclick=()=>{mode="test-results";load()};$("group").onchange=()=>load();
async function transition(next){if(!confirm(next==="open"?"De enquête wordt toegankelijk voor alle spelers. Doorgaan?":"De enquête wordt definitief gesloten. Er kunnen geen nieuwe echte antwoorden worden ingestuurd. Doorgaan?"))return;try{await call("transition",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({phase:next})});await enter();message(next==="open"?"Enquête geopend.":"Enquête definitief gesloten.")}catch(e){message(e.message,true)}}
$("open").onclick=()=>transition("open");$("close").onclick=()=>transition("closed");
$("clear").onclick=async()=>{if(!confirm("Alle proefinzendingen wissen? Echte inzendingen blijven behouden."))return;try{await call("clear-tests",{method:"POST"});await enter();message("Proefinzendingen gewist.")}catch(e){message(e.message,true)}};
$("logout").onclick=async()=>{serial++;resetReport();await client.auth.signOut();$("includeComments").checked=false;setTab("overview");$("dash").hidden=true;$("login").hidden=false;message("Uitgelogd.")};
const csvCell=v=>'"'+String(v??"").replace(/^[\s]*[=+@\-]/,"'$&").replace(/"/g,'""')+'"';
$("csv").onclick=()=>{if(!report||report.suppressed)return;const rows=[["Onderdeel","Vraag","Antwoord","Aantal","Gemiddelde","Status"]];for(const q of report.questions){const part=schema.sections[q.section];if(q.suppressed){rows.push([part,q.label,"","","","Afgeschermd"]);continue}if(q.type==="text"){for(const t of q.comments||[])rows.push([part,q.label,t,"","","Toelichting"])}else{if(["currency","distance","duration"].includes(q.type))rows.push([part,q.label,"Gemiddelde ("+q.unit+")",q.count,q.average,"Meting"],[part,q.label,"Mediaan ("+q.unit+")",q.count,q.median,"Meting"]);if(q.id==="qwalkCombined")rows.push([part,q.label,"Geschatte gemiddelde looptijd (min)",q.count,q.averageMinutes,"80 m/min"],[part,q.label,"Geschatte mediane looptijd (min)",q.count,q.medianMinutes,"80 m/min"]);for(const c of q.counts||[])rows.push([part,q.label,c.option,c.count,q.average??"","Resultaat"])}}const data="\ufeff"+rows.map(r=>r.map(csvCell).join(";")).join("\r\n");const url=URL.createObjectURL(new Blob([data],{type:"text/csv;charset=utf-8"}));const a=el("a");a.href=url;a.download="OPTSCH_Ranking_Evaluatie_2026_"+(report.test?"TEST_":"")+report.group+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
(async()=>{const {data:{session}}=await client.auth.getSession();if(session){try{await enter()}catch(e){message(e.message,true)}}})();
