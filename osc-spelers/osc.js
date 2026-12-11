(function(){
'use strict';
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const names={voorronde:'Voorronde',kwartfinale:'Kwartfinale',halve_finale:'Halve finale',finale:'Finale'};
const statuses={actief:'Actief',gearchiveerd:'Archief',afgerond:'Afgerond',gepland:'Gepland',bezig:'Bezig',geannuleerd:'Geannuleerd'};
const label=v=>statuses[v]||v||'Nog niet gestart';
const date=v=>v?new Date(v+'T12:00:00').toLocaleDateString('nl-NL',{day:'numeric',month:'long',year:'numeric'}):'Datum nog onbekend';
const n=v=>Number(v)||0;
let sb,state,tab='overview',loading=false;
const timeout=p=>{let t;return Promise.race([Promise.resolve(p),new Promise((_,reject)=>{t=setTimeout(()=>reject(new Error('De server reageert niet. Probeer opnieuw.')),15000);})]).finally(()=>clearTimeout(t));};
function table(head,rows){return '<div class="osc-scroll"><table class="osc-table"><thead><tr>'+head.map(v=>'<th>'+esc(v)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr'+(r.mine?' class="mine"':'')+'>'+r.cells.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';}
const stat=(title,val)=>'<div class="osc-stat"><span>'+esc(title)+'</span><strong>'+esc(val)+'</strong></div>';
const person=p=>esc(p.name)+(p.mine?' <small>· jij</small>':'');
const qualified=p=>p.qualified===true?'<span class="osc-good">Door</span>':p.qualified===false?'<span class="osc-out">Uitgeschakeld</span>':'<span class="osc-neutral">Nog niet definitief</span>';
function resultsCard(r,s,draw=false,query=''){
 const finished=s.status==='afgerond',rows=(s.players||[]).filter(p=>!query||p.name.toLocaleLowerCase('nl-NL').includes(query));
 if(query&&!rows.length)return '';
 let body='<article class="osc-sng"><div class="row heading"><h3>'+esc(s.title)+'</h3><span class="pill">'+esc(label(s.status))+'</span></div><p class="muted">'+esc(date(s.date))+' · '+s.players.length+' spelers</p>';
 if(draw||!finished){
 body+=rows.length?'<div class="osc-player-list">'+rows.map(p=>'<div class="osc-player'+(p.mine?' mine':'')+'">'+person(p)+'</div>').join('')+'</div>':'<p class="muted">Nog geen spelers ingedeeld.</p>';
 if(!draw)body+='<p class="muted tiny">De definitieve uitslag is nog niet beschikbaar.</p>';
 }else{
 body+=table([r.type==='finale'?'Eindpositie':'Tafelplaats','Speler','KO’s',...(r.type==='finale'?[]:['Resultaat'])],rows.map(p=>({mine:p.mine,cells:[p.position==null?'—':esc(p.position+'e'),person(p),p.busts==null?'—':esc(p.busts),...(r.type==='finale'?[]:[qualified(p)])]})));
 }
 return body+'</article>';
}
function render(){
 if(!state)return;
 const s=state.seasons[Number($('season').value)||0];
 $('content').innerHTML='';$('season-title').textContent=s?'OSC '+(s.year??s.name)+' · '+label(s.status):'OSC';
 document.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===tab)));
 $('round-filter').hidden=!['draw','results'].includes(tab);
 $('search-filter').hidden=!['players','draw','results','final'].includes(tab);
 if(!s){$('content').innerHTML='<p class="muted">Er zijn nog geen openbare OSC-edities.</p>';return;}
 const rounds=s.rounds||[],all=rounds.flatMap(r=>(r.sngs||[]).map(t=>({r,t}))),done=all.filter(x=>x.t.status==='afgerond'),final=rounds.find(r=>r.type==='finale');
 const query=$('search').value.trim().toLocaleLowerCase('nl-NL'),stage=$('round').value;
 let body='';
 if(tab==='overview'){
 const champion=final?.sngs?.flatMap(t=>t.status==='afgerond'?t.players:[]).find(p=>p.position===1);
 const next=all.filter(x=>x.t.date&&x.t.status==='gepland').sort((a,b)=>a.t.date.localeCompare(b.t.date))[0];
 if(champion)body+='<div class="osc-champion"><span>OSC-kampioen</span><strong>'+person(champion)+'</strong></div>';
 body+='<div class="osc-stats">'+stat('Deelnemers',s.participants.length)+stat('Vastgestelde SNG’s',all.length)+stat('Afgerond',done.length+' / '+all.length)+stat('Verwerkte uitslagen',done.reduce((sum,x)=>sum+x.t.players.filter(p=>p.position>0).length,0))+'</div>';
 if(next)body+='<article class="osc-sng"><h3>Eerstvolgende SNG</h3><p>'+esc(next.t.title)+' · '+esc(date(next.t.date))+'</p></article>';
 body+='<h3>Voortgang per ronde</h3>'+rounds.map(r=>{const t=r.sngs||[],a=t.filter(x=>x.status==='afgerond').length;return '<article class="osc-sng"><div class="row heading"><strong>'+esc(names[r.type]||r.type)+'</strong><span class="pill">'+esc(label(r.status))+'</span></div><div class="osc-progress"><b style="width:'+(t.length?a/t.length*100:0)+'%"></b></div><p class="muted">'+a+' van '+t.length+' SNG’s afgerond</p></article>';}).join('');
 }else if(tab==='players'){
 const histories=new Map();
 all.forEach(({r,t})=>{if(t.status==='geannuleerd')return;t.players.forEach(p=>{const arr=histories.get(p.player_id)||[];arr.push({r,t,p});histories.set(p.player_id,arr);});});
 const rows=s.participants.filter(p=>!query||p.name.toLocaleLowerCase('nl-NL').includes(query)).map(p=>{
 const h=(histories.get(p.id)||[]).slice().sort((a,b)=>a.r.order-b.r.order||String(a.t.date||'').localeCompare(String(b.t.date||''))),last=h.at(-1),played=h.filter(x=>x.t.status==='afgerond'&&x.p.position>0);
 let outcome='Ingeschreven';
 if(last){if(last.t.status!=='afgerond'||!last.p.position)outcome='<span class="osc-neutral">Ingedeeld</span>';else if(last.r.type==='finale')outcome='<span class="osc-gold">'+esc(last.p.position+'e plaats')+'</span>';else outcome=qualified(last.p);}
 return {mine:p.mine,cells:[person(p),last?esc(names[last.r.type]||last.r.type):'—',outcome,esc(played.length),esc(played.reduce((sum,x)=>sum+n(x.p.busts),0))]};
 });
 body='<h3>Deelnemers en voortgang</h3><p class="muted">Alleen finalisten hebben een definitieve eindpositie. De overige spelers worden alfabetisch getoond.</p>'+table(['Speler','Laatste ronde','Resultaat','SNG’s','KO’s'],rows)+(rows.length?'':'<p>Geen spelers gevonden.</p>');
 }else{
 const selected=tab==='final'?[final].filter(Boolean):rounds.filter(r=>stage==='all'||r.type===stage);
 body=selected.map(r=>{const ss=(r.sngs||[]).filter(t=>tab!=='results'||t.status==='afgerond');const cards=ss.map(t=>resultsCard(r,t,tab==='draw',query)).filter(Boolean);return '<h3>'+esc(names[r.type]||r.type)+'</h3>'+(cards.join('')||'<p class="muted">'+(query?'Geen passende spelers gevonden.':tab==='results'?'Nog geen afgeronde SNG’s.':'Nog geen definitieve indeling.')+'</p>');}).join('')||'<p class="muted">De finale is nog niet vastgesteld.</p>';
 }
 $('content').innerHTML=body;
}
function setRoundOptions(){
 const s=state.seasons[Number($('season').value)||0],prev=$('round').value;
 $('round').innerHTML='<option value="all">Alle rondes</option>'+((s?.rounds)||[]).map(r=>'<option value="'+esc(r.type)+'">'+esc(names[r.type]||r.type)+'</option>').join('');
 if(Array.from($('round').options).some(o=>o.value===prev))$('round').value=prev;
}
async function load(){
 if(loading)return;loading=true;$('refresh').disabled=true;$('status').textContent='OSC-gegevens laden…';$('retry').hidden=true;
 try{const {data,error}=await timeout(sb.rpc('optsch_osc_player_overview'));if(error)throw error;
 const prev=state?.seasons?.[Number($('season').value)||0];state=data;
 $('season').innerHTML=state.seasons.map((s,i)=>'<option value="'+i+'">'+esc((s.year??s.name)+' · '+label(s.status))+'</option>').join('');
 let idx=prev?state.seasons.findIndex(s=>s.year===prev.year&&s.name===prev.name):-1;if(idx<0)idx=state.seasons.findIndex(s=>s.status==='actief');$('season').value=String(Math.max(0,idx));
 $('manage').hidden=!state.can_manage;setRoundOptions();$('workspace').hidden=false;render();$('status').textContent='';
 }catch(err){$('status').textContent='OSC laden mislukt: '+(err.message||err);$('retry').hidden=false;}
 finally{loading=false;$('refresh').disabled=false;}
}
document.addEventListener('DOMContentLoaded',async()=>{
 $('retry').addEventListener('click',()=>location.reload());
 if(!window.supabase?.createClient){$('status').textContent='De inlogmodule kon niet worden geladen.';$('retry').hidden=false;return;}
 sb=window.supabase.createClient('https://lnlaqrljtwrxtfsyotnn.supabase.co','sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI');
 try{const {data,error}=await timeout(sb.auth.getSession());if(error)throw error;if(!data.session){$('status').textContent='Log eerst in via het OPTSCH-overzicht.';return;}}
 catch(err){$('status').textContent='Toegang controleren mislukt: '+err.message;$('retry').hidden=false;return;}
 document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>{tab=b.dataset.tab;$('search').value='';render();}));
 $('season').addEventListener('change',()=>{setRoundOptions();render();});$('round').addEventListener('change',render);$('search').addEventListener('input',render);$('refresh').addEventListener('click',()=>void load());await load();
});
})();