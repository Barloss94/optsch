(function(){
'use strict';
const $=id=>document.getElementById(id);
const fmt=new Intl.NumberFormat('nl-NL',{maximumFractionDigits:2});
const n=v=>fmt.format(Number(v)||0);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={all:'Alle competities',ranking:'Ranking',osc:'OSC',ohc:'OHC',supercup:'Supercup'};
const modules=['ranking','osc','ohc','supercup'];
const timeout=p=>{let t;return Promise.race([Promise.resolve(p),new Promise((_,reject)=>{t=setTimeout(()=>reject(new Error('De server reageert niet. Probeer opnieuw.')),15000);})]).finally(()=>clearTimeout(t));};
let db,state,mode='all',loading=false;
function render(){
 if(!state)return;
 const module=$('competition').value,year=Number($('year').value),search=$('search').value.trim().toLocaleLowerCase('nl-NL');
 document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
 $('year-label').hidden=mode!=='season';
 $('board-title').textContent=mode==='all'?'All-Time XP Ranking':'XP Ranking '+year;
 $('description').textContent=mode==='all'?'Gewogen XP uit alle seizoenen. Referentieseizoen '+state.reference_year+'. Oudere seizoenen blijven minimaal 10% meetellen.':'Alle behaalde XP van seizoen '+year+' telt voor 100% mee.';
 const base=mode==='all'?state.all_time:state.seasonal.filter(r=>r.season_year===year);
 const score=r=>Number(module==='all'?r.xp:r[module])||0;
 const sorted=base.filter(r=>score(r)>0).slice().sort((a,b)=>score(b)-score(a)||a.name.localeCompare(b.name,'nl-NL'));
 let last=null,rank=0;
 const ranked=sorted.map((r,i)=>{const s=score(r);if(s!==last){last=s;rank=i+1;}return {...r,score:s,shownRank:rank};});
 const own=ranked.find(r=>r.mine);
 $('mine').innerHTML=own?'<div class="xp-my"><span>Jouw positie <strong>#'+own.shownRank+'</strong></span><span><strong>'+n(own.score)+' XP</strong>'+(mode==='all'&&module==='all'?' · '+n(own.raw_xp)+' levenslang verdiend':'')+'</span></div>':'';
 const cols=module==='all'?modules:[];
 $('board-head').innerHTML='<tr><th>Positie</th><th>Speler</th>'+cols.map(m=>'<th>'+labels[m]+'</th>').join('')+(mode==='all'&&module==='all'?'<th>Verdiend</th>':'')+'<th>XP</th></tr>';
 const visible=ranked.filter(r=>r.name.toLocaleLowerCase('nl-NL').includes(search));
 $('board-body').innerHTML=visible.map(r=>'<tr class="'+(r.mine?'my-row':'')+'"><td class="'+(r.shownRank<=3?'top-rank':'')+'">'+r.shownRank+'</td><td>'+esc(r.name)+(r.mine?' · jij':'')+'</td>'+cols.map(m=>'<td>'+n(r[m])+'</td>').join('')+(mode==='all'&&module==='all'?'<td>'+n(r.raw_xp)+'</td>':'')+'<td>'+n(r.score)+'</td></tr>').join('');
 $('empty').hidden=visible.length>0;
 $('row-count').textContent=visible.length+' van '+ranked.length+' spelers · '+labels[module];
 $('coverage').textContent=state.unverified_ohc_matches?state.unverified_ohc_matches+' persoonlijke OHC-duelresultaten wachten nog op identiteitscontrole en tellen nog niet mee.':'';
 $('weights').innerHTML=[100,75,60,50,40,10].map((w,i)=>'<div class="xp-weight"><span>'+esc(i===5?(state.reference_year-5)+' en ouder':state.reference_year-i)+'</span><div class="xp-track"><b style="width:'+w+'%"></b></div><span>'+w+'%</span></div>').join('');
}
async function load(){
 if(loading)return;loading=true;$('refresh').disabled=true;$('status').textContent='XP berekenen…';
 try{
 const {data,error}=await timeout(db.rpc('optsch_xp_rankings'));if(error)throw error;
 state=data;
 const prev=$('year').value;const years=[...new Set([state.reference_year,...state.seasons])].sort((a,b)=>b-a);
 $('year').innerHTML=years.map(y=>'<option value="'+y+'">'+y+'</option>').join('');
 if(years.includes(Number(prev)))$('year').value=prev;
 $('workspace').hidden=false;render();$('status').textContent='';
 }catch(err){$('status').textContent='XP laden mislukt: '+(err.message||err);}
 finally{loading=false;$('refresh').disabled=false;}
}
document.addEventListener('DOMContentLoaded',async()=>{
 if(!window.supabase?.createClient){$('status').textContent='De inlogmodule kon niet worden geladen.';return;}
 db=window.supabase.createClient('https://lnlaqrljtwrxtfsyotnn.supabase.co','sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI');
 try{const {data,error}=await timeout(db.auth.getSession());if(error)throw error;if(!data.session){$('status').textContent='Log eerst in via het OPTSCH-overzicht.';return;}}
 catch(err){$('status').textContent='Toegang controleren mislukt: '+err.message;return;}
 const query=new URLSearchParams(location.search);if(query.get('mode')==='season')mode='season';
 document.querySelectorAll('[data-mode]').forEach(b=>b.addEventListener('click',()=>{mode=b.dataset.mode;render();}));
 $('year').addEventListener('change',render);$('competition').addEventListener('change',render);$('search').addEventListener('input',render);$('refresh').addEventListener('click',()=>void load());
 await load();
});
})();
