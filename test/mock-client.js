/* Fictional browser-only test API. No real credentials or network calls. */
(function(g){
'use strict';
const KEY='optsch-full-demo-v1',uid='00000000-0000-4000-8000-000000000001',now=()=>new Date().toISOString(),id=()=>crypto.randomUUID(),date=(n=0)=>new Date(Date.now()+n*86400000).toISOString(),day=n=>date(n).slice(0,10),clone=x=>structuredClone(x);
const roles=['admin','player','viewer','general','ranking','ranking_results','osc','ohc','supercup','season_approver','cashgame'];
const names=['Alex van Dijk','Robin Bos','Sam Visser','Noa Bakker','Kim de Vries','Jules Smit','Charlie Meijer','Riley Jansen','Dani van Leeuwen','Jamie Peters','Max Mulder','Bo van der Meer','Sacha Vos','Sky Hendriks','Jo de Groot','Liv Verhoeven','Pip van Gelder','Ari Brouwer','Isa de Wit','Tess van Dam','Mika Jacobs','Lou van den Berg','Jip de Graaf','Nikki Kok','Sven van Vliet','Luca Scholten','Ren van Loon','Dylan van Beek','Taylor Willems','Quinn Dekker','Nino van Rijn','Suze van der Wal'];
const players=names.map((name,i)=>({id:i+1,player_id:i+1,preferred_name:name,display_name:name,name,naam:name,season_id:3,active:true,is_active:true}));
const sources=['ranking','osc','ranking_period_1','ranking_period_2','ranking_period_3','ranking_period_4','ranking_finale'].map(key=>({key,label:key.replaceAll('_',' '),slots:1}));
function seed(){
 const rounds=Array.from({length:34},(_,i)=>({id:i+1,season_id:3,round_number:i+1,round_date:day(i*6-30),date:day(i*6-30),round_type:i===17?'team_event':'normal',double_points:false}));
 const results=rounds.slice(0,5).flatMap((r,i)=>players.slice(0,18).map((_,j)=>{const p=players[(j+i)%18];return {id:id(),season_id:3,round_number:r.round_number,round_id:r.id,player_id:p.id,player_name:p.name,position:j+1,points:18-j,prize:j<3?[40,25,15][j]:0};}));
 const roster=()=>players.slice(1,9).map(p=>({ref:String(p.id),id:String(p.id),name:p.name,availability:{},withdrawn:false}));
 const wait=()=>players.slice(9,12).map((p,i)=>({id:String(p.id),name:p.name,status:'waiting',position:i+1,registered_at:date(-3+i),account:true,availability:{}}));
 const cup=()=>({limit:8,deadline:date(30),opens_at:date(-5),roster:roster(),entries:wait(),drawn:false});
 const oscRounds=['voorronde','kwartfinale','halve_finale','finale'].map((type,i)=>({id:i+1,season_id:3,type,naam:type,sort_order:i+1,status:'gepland'}));
 return {role:'admin',actor:1,signed:true,choice:'full',terms:true,privacy:true,profile:{first_name:'Alex',last_name:'van Dijk',display_name:names[0],email:'alex@example.invalid',ranking_player_id:1,player_id:1},cup:{osc:cup(),ohc:cup()},notices:[{event_key:'demo-welcome',title:'Welkom in de testomgeving',body:'Dit is een fictieve melding.',created_at:now(),path:'/profiel/'}],votes:{},tables:{
  optsch_ranking_seasons:[{id:3,year:2027,name:'Seizoen 3',is_active:true,best_results_count:24,variable_rules:{regulation_version:2027,buy_in:7.5,finale_contribution:2.5,best_results_count:24,period_best_results:6,payments_enabled:false}}],
  players:clone(players),rounds,round_results:results,round_entries:results.map(r=>({id:id(),season_id:3,round_number:r.round_number,round_id:r.round_id,player_id:r.player_id,created_at:now()})),finale_settings:[{id:1,season_id:3,total_stack:1080000,base_stack:15000}],
  cashgame_sessions:[{id:'cg-demo-1',code:'TEST001',session_date:day(-2),game_type:'Speltype A',big_blind:1,host_player_id:'DEMO01'}],cashgame_results:[{id:'cg-result-1',session_id:'cg-demo-1',player_id:'DEMO01',first_name:'Alex',hands:30,buy_in:100,profit:20,tips:0},{id:'cg-result-2',session_id:'cg-demo-1',player_id:'DEMO02',first_name:'Robin',hands:30,buy_in:100,profit:-20,tips:0}],
  osc_seasons:[{id:3,jaar:2027,naam:'OSC 2027',status:'actief',created_at:now(),buyin:10}],
  osc_rounds:oscRounds,osc_players:players.slice(0,24).map(p=>({...p,naam:p.name,paid:true,verhinderd:{}})),osc_sngs:[{id:1,season_id:3,round_id:1,datum:day(10),naam:'SNG 1',status:'gepland'}],osc_sng_players:players.slice(0,8).map(p=>({id:id(),sng_id:1,player_id:p.id})),
  ohc_events:[{id:'demo-ohc',version:1,state:{players:roster().map(p=>({id:p.ref,name:p.name,blocked:[]})),draw:[],results:{},schedule:{},settings:{title:'OPTSCH HEADS-UP CUP 2027'}}}],
  supercup_editions:[{id:3,year:2027,status:'gepland',qualification_sources:sources,event_date:null,start_time:null}],supercup_qualifiers:sources.map((s,i)=>({id:i+1,edition_id:3,qualification:s.key,player_id:i+1,player_name_snapshot:names[i],source_position:1})),
  optsch_terms_releases:[{release_id:1,version:'1.0',acceptance_version:'1.0',effective_on:'2026-01-01',summary:'Testversie'}],optsch_privacy_releases:[{release_id:1,version:'1.0',effective_on:'2026-01-01',summary:'Testversie'}]
 }};
}
let state;try{state=JSON.parse(localStorage.getItem(KEY))||seed()}catch{state=seed()}
const save=()=>localStorage.setItem(KEY,JSON.stringify(state));save();
const ok=(data=null,count=null)=>({data:clone(data),error:null,count,status:200});
const fail=message=>({data:null,error:{message,code:'DEMO_UNSUPPORTED'},status:400});
const admin=c=>state.role==='admin'||state.role===c;
const approved=()=>state.signed&&state.role!=='viewer';
const user=()=>state.signed?{id:uid,email:state.profile.email,role:'authenticated',user_metadata:{display_name:state.profile.display_name}}:null;
const session=()=>user()?{user:user(),access_token:'demo-only',refresh_token:'demo-only',expires_at:Math.floor(Date.now()/1000)+3600}:null;
const profile=()=>({id:uid,...state.profile,role:state.role==='admin'?'admin':state.role==='viewer'?'viewer':'player',financial_stats_enabled:admin('ranking')});
const listeners=new Set();
function authEvent(event){save();for(const f of listeners)queueMicrotask(()=>f(event,session()))}
function auth(){
 return {getSession:async()=>ok({session:session()}),getUser:async()=>ok({user:user()}),onAuthStateChange(f){listeners.add(f);queueMicrotask(()=>f('INITIAL_SESSION',session()));return {data:{subscription:{unsubscribe:()=>listeners.delete(f)}}}},signOut:async()=>{state.signed=false;authEvent('SIGNED_OUT');return ok()},signInWithPassword:async({email,password}={})=>{if(!email?.endsWith('@example.invalid')||password!=='Test1234!')return fail('Gebruik alex@example.invalid en Test1234!');state.signed=true;authEvent('SIGNED_IN');return ok({session:session(),user:user()})},signUp:async({email,options}={})=>{if(!email?.endsWith('@example.invalid'))return fail('Gebruik uitsluitend een fictief @example.invalid adres.');state.profile.email=email;state.profile.display_name=options?.data?.display_name||'Nieuwe testspeler';state.role='viewer';state.signed=true;state.terms=false;state.privacy=false;authEvent('SIGNED_IN');return ok({user:user(),session:session()})},resetPasswordForEmail:async()=>ok(),updateUser:async()=>ok({user:user()}),refreshSession:async()=>ok({session:session()}),mfa:{listFactors:async()=>ok({all:[],totp:[],phone:[]})}};
}
const aliases={optsch_ranking_display_players:'players',optsch_ranking_display_round_results:'round_results',optsch_ranking_display_final_results:'final_results',optsch_ranking_team_event_players:'team_event_players',optsch_supercup_display_qualifiers:'supercup_qualifiers'};
function rows(table){
 switch(table){
 case 'profiles':return [profile(),{id:'guest-demo',email:'gast@example.invalid',display_name:'Nieuwe testgast',role:state.guestApproved?'player':'viewer',created_at:now()}];
 case 'optsch_module_managers':return ['ranking','osc','ohc','supercup','cashgame'].filter(admin).map(module=>({user_id:uid,module}));
 case 'optsch_general_managers':return admin('general')?[{user_id:uid}]:[];
 case 'optsch_season_approvers':return (admin('season_approver')?['ranking','osc','ohc','supercup']:[]).map(competition=>({user_id:uid,competition}));
 case 'osc_app_users':return [{user_id:uid,naam:state.profile.display_name,role:admin('osc')?'admin':'player',active:approved()}];
 case 'optsch_terms_acceptances':return state.terms?[{version:'1.0',accepted_at:now()}]:[];
 case 'optsch_privacy_acknowledgements':return state.privacy?[{version:'1.0',acknowledged_at:now()}]:[];
 case 'ohc_events':if(!admin('ohc'))return [];break;
 }
 return state.tables[aliases[table]||table]||[];
}
function canWrite(t){if(!approved()&&!['optsch_terms_acceptances','optsch_privacy_acknowledgements'].includes(t))return false;if(t.startsWith('cashgame_'))return admin('cashgame');if(t.startsWith('osc_'))return admin('osc');if(t.startsWith('ohc_'))return admin('ohc');if(t.startsWith('supercup_'))return admin('supercup');if(t.startsWith('optsch_terms_')||t.startsWith('optsch_privacy_'))return true;return admin('ranking')||state.role==='ranking_results'&&['round_results','round_entries','rounds'].includes(t)}
class Query{
 constructor(t){this.t=t;this.filters=[];this.sort=[];this.mode='select';this.start=0;this.end=Infinity;this.returning=false}
 select(_columns,opts){this.returning=true;this.head=opts?.head;return this}
 eq(k,v){this.filters.push(r=>String(r[k])===String(v));return this}
 neq(k,v){this.filters.push(r=>String(r[k])!==String(v));return this}
 is(k,v){this.filters.push(r=>(r[k]??null)===v);return this}
 in(k,v){this.filters.push(r=>v.map(String).includes(String(r[k])));return this}
 gt(k,v){this.filters.push(r=>r[k]>v);return this} gte(k,v){this.filters.push(r=>r[k]>=v);return this}
 lt(k,v){this.filters.push(r=>r[k]<v);return this} lte(k,v){this.filters.push(r=>r[k]<=v);return this}
 ilike(k,v){this.filters.push(r=>String(r[k]||'').toLowerCase().includes(String(v).replaceAll('%','').toLowerCase()));return this}
 match(v){Object.entries(v).forEach(([k,x])=>this.eq(k,x));return this}
 not(k,op,v){if(op==='is')this.filters.push(r=>(r[k]??null)!==v);else this.neq(k,v);return this}
 order(k,o={}){this.sort.push([k,o.ascending!==false]);return this}
 limit(n){this.end=this.start+n;return this} range(a,b){this.start=a;this.end=b+1;return this}
 single(){this.one=true;return this} maybeSingle(){this.one=true;return this}
 insert(v){this.mode='insert';this.v=v;this.returning=false;return this}
 update(v){this.mode='update';this.v=v;this.returning=false;return this}
 upsert(v,o){this.mode='upsert';this.v=v;this.conflict=o?.onConflict;this.returning=false;return this}
 delete(){this.mode='delete';this.returning=false;return this}
 execute(){let data=rows(this.t),match=r=>this.filters.every(f=>f(r));
 if(this.mode!=='select'){
  if(!canWrite(this.t))return fail('Geen beheerrechten in deze testrol.');
  if(this.t==='optsch_terms_acceptances'){state.terms=true;save();return ok()}
  if(this.t==='optsch_privacy_acknowledgements'){state.privacy=true;save();return ok()}
  let t=aliases[this.t]||this.t;data=state.tables[t]||=[];let changed=[];
  if(this.mode==='insert'||this.mode==='upsert'){for(let v of [].concat(this.v)){const keys=this.conflict?.split(',')||['id'];const old=this.mode==='upsert'&&data.find(r=>keys.every(k=>v[k]!=null&&String(r[k])===String(v[k])));if(old){Object.assign(old,v);changed.push(old)}else{let item={id:id(),created_at:now(),...v};data.push(item);changed.push(item)}}}
  if(this.mode==='update')for(const r of data.filter(match)){Object.assign(r,this.v);changed.push(r)}
  if(this.mode==='delete'){changed=data.filter(match);state.tables[t]=data.filter(r=>!match(r))}
  save();return ok(this.returning?(this.one?changed[0]||null:changed):null);
 }
 let result=data.filter(match),count=result.length;result.sort((a,b)=>{for(const [k,asc] of this.sort){let x=a[k],y=b[k];if(x!==y)return (x==null?1:y==null?-1:x>y?1:-1)*(asc?1:-1)}return 0});result=result.slice(this.start,this.end);return ok(this.head?null:this.one?result[0]||null:result,count)}
 then(resolve,reject){try{return Promise.resolve(this.execute()).then(resolve,reject)}catch(e){return Promise.resolve(fail(e.message)).then(resolve,reject)}}
}
function notice(title,body,path,deadline){state.notices.unshift({event_key:id(),title,body,path,deadline_at:deadline,created_at:now(),action_required:!!deadline})}
function offer(c){const cup=state.cup[c];if(cup.roster.filter(r=>!r.withdrawn).length+cup.entries.filter(e=>e.status==='offered').length>=cup.limit)return;const next=cup.entries.find(e=>e.status==='waiting');if(next){next.status='offered';next.deadline_at=new Date(Math.ceil((Date.now()+48*3600000)/900000)*900000).toISOString();notice('Wachtlijst '+c.toUpperCase(),'Informeer '+next.name+' over de vrijgekomen plaats.','/inschrijven/?competitie='+c,next.deadline_at)}}
function cupView(c){const x=state.cup[c];for(const e of x.entries)if(e.status==='offered'&&Date.parse(e.deadline_at)<Date.now()){e.status='expired';offer(c)}const own=r=>({...r,own:r.name===state.profile.display_name});return {...x,available:true,title:c.toUpperCase()+' 2027',manager:admin(c),open:!x.drawn&&Date.parse(x.deadline)>Date.now()&&(!x.opens_at||Date.parse(x.opens_at)<=Date.now()),window_enabled:true,server_now:now(),count:x.roster.filter(r=>!r.withdrawn).length,roster:x.roster.map(own).filter(r=>admin(c)||r.own),entries:x.entries.map(own).filter(r=>admin(c)||r.own)}}
function dateState(){const ed=state.tables.supercup_editions[0],v=Object.values(state.votes);return {finale_date:'2027-11-27',proposal_date:'2027-12-04',first_date:'2027-11-28',last_date:'2027-12-11',deadline:'2027-11-30',today:day(0),submitted:v.length,target:7,qualified:7,mine:approved()&&state.actor<=7,can_submit:approved()&&state.actor<=7&&!ed.event_date,qualifications_finalized:true,my_dates:state.votes[state.actor]?.dates||null,my_start_time:state.votes[state.actor]?.time||null,confirmed_date:ed.event_date,start_time:ed.start_time,can_reschedule:admin('supercup')}}
function rpc(name,a={}){
 let c=a.p_comp||a.p_competition, x=state.cup[c], t=state.tables, out;
 switch(name){
 case 'is_cashgame_manager':return ok(admin('cashgame'));
 case 'cashgame_jackpot_contributions':case 'cashgame_recipient_choices':case 'cashgame_account_choices':return ok([]);
 case 'cashgame_schedule_month':return ok({games:(state.cashSchedule||=[]).filter(g=>g.date.startsWith(a.p_month.slice(0,7))),ranking:t.rounds.filter(r=>r.round_date?.startsWith(a.p_month.slice(0,7))).map(r=>({date:r.round_date,round_number:r.round_number}))});
 case 'cashgame_schedule_action':{if(!admin('cashgame'))return fail('Geen beheerrechten');let items=state.cashSchedule||=[],game=items.find(g=>g.date===a.p_date);if(a.p_action==='delete'){state.cashSchedule=items.filter(g=>g.date!==a.p_date)}else if(a.p_action==='release'&&game){game.host=null;game.mine=false}else{if(!game){game={date:a.p_date,extra:true,host:null};items.push(game)}if(a.p_action==='claim'){game.host=state.profile.first_name;game.mine=true}if(a.p_time!==undefined)game.time=a.p_time}break}
 case 'optsch_is_approved_user':return ok(approved());
 case 'optsch_is_module_manager':return ok(admin(a.p_module));
 case 'optsch_is_general_manager':return ok(admin('general'));
 case 'optsch_test_role_state':return ok(state.role);
 case 'optsch_test_set_role':if(roles.includes(a.p_role)){state.role=a.p_role;save();return ok()}return fail('Onbekende rol');
 case 'optsch_my_name_privacy':if(a.p_choice){state.choice=a.p_choice;save()}return ok({choice:state.choice,current_choice:state.choice,needs_choice:false,display_name:state.profile.display_name,full_name:state.profile.display_name,short_name:state.profile.first_name+' '+state.profile.last_name.slice(0,1)+'.'});
 case 'optsch_list_display_names':return ok(Object.fromEntries(players.map(p=>[p.id,p.name])));
 case 'optsch_ranking_2027_official':return ok({});
 case 'optsch_osc_annual_byes':return ok([]);
 case 'optsch_osc_player_overview':return ok({can_manage:admin('osc'),approved:approved(),seasons:t.osc_seasons.map(s=>({...s,year:s.jaar,participants:t.osc_players.map(p=>({...p,name:p.naam,mine:p.id===state.actor})),players:t.osc_players,rounds:t.osc_rounds.map(r=>({...r,sngs:t.osc_sngs.filter(z=>z.round_id===r.id).map(z=>({...z,title:z.naam,date:z.datum,players:t.osc_sng_players.filter(e=>e.sng_id===z.id).map(e=>({...e,name:players.find(p=>p.id===e.player_id)?.name,mine:e.player_id===state.actor}))}))}))}))});
 case 'optsch_ohc_display_event':return ok({event_id:t.ohc_events[0].id,state:t.ohc_events[0].state});
 case 'ohc_save_state':if(!admin('ohc'))return fail('Geen beheerrechten');t.ohc_events[0].state=a.p_state||a.state||t.ohc_events[0].state;t.ohc_events[0].version++;save();return ok(t.ohc_events[0].version);
 case 'optsch_play_calendar':{let entries=[...t.rounds.map(r=>({competition:'ranking',date:r.round_date||r.date,label:'Ronde '+r.round_number,status:'Gepland',time:'20:00'})),...t.osc_sngs.map(r=>({competition:'osc',date:r.datum,label:r.naam,status:'Gepland',time:'20:00'})),{competition:'ohc',date:day(12),label:'Duel 1',status:'Gepland',time:'20:00'},{competition:'supercup',date:t.supercup_editions[0].event_date||'2027-12-04',label:'Supercup',status:t.supercup_editions[0].event_date?'Definitief':'Voorgestelde datum',time:t.supercup_editions[0].start_time}];return ok({entries:entries.filter(e=>a.p_competition==='all'||e.competition===a.p_competition),cashgame:admin('cashgame')})}
 case 'optsch_cup_registration_state':if(!approved()||!x)return fail('Geen toegang');out=cupView(c);save();return ok(out);
 case 'optsch_cup_registration_period':if(!x||!admin(c))return fail('Geen beheerrechten');Object.assign(x,{opens_at:a.p_opens_at,deadline:a.p_deadline,limit:a.p_limit});break;
 case 'optsch_cup_register':{if(!x||!approved()||!cupView(c).open)return fail('Inschrijving gesloten');const n=a.p_name||state.profile.display_name;if(a.p_name&&!admin(c))return fail('Geen beheerrechten');if(x.roster.some(r=>r.name===n&&!r.withdrawn)||x.entries.some(e=>e.name===n&&['waiting','offered'].includes(e.status)))return fail('Al ingeschreven');const ref=id(),r={id:ref,ref,name:n,availability:a.p_availability||{},registered_at:a.p_registered_at||now()};if(a.p_waitlist||x.limit!=null&&x.roster.filter(r=>!r.withdrawn).length+x.entries.filter(e=>e.status==='offered').length>=x.limit){x.entries.push({...r,status:'waiting',position:x.entries.length+1,account:true});out={status:'waiting'}}else{x.roster.push(r);out={status:'accepted'}}break}
 case 'optsch_cup_demote':
 case 'optsch_cup_withdraw':{if(!x)return fail('Geen competitie');let r=x.roster.find(r=>r.ref===a.p_ref),e=x.entries.find(e=>e.id===a.p_ref);if(!admin(c)&&(r||e)?.name!==state.profile.display_name)return fail('Geen toegang');if(r){r.withdrawn=true;if(name.endsWith('demote'))x.entries.push({...r,status:'waiting',registered_at:now()});offer(c)}else if(e){e.status='withdrawn';offer(c)}break}
 case 'optsch_cup_respond':for(const [comp,cup] of Object.entries(state.cup)){const e=cup.entries.find(e=>e.id===a.p_id&&e.status==='offered');if(e){if(!admin(comp)&&e.name!==state.profile.display_name)return fail('Geen toegang');if(Date.parse(e.deadline_at)<Date.now())return fail('Reactietermijn verlopen');e.status=a.p_accept?'accepted':'declined';if(a.p_accept)cup.roster.push({...e,ref:e.id,withdrawn:false});else offer(comp);break}}break;
 case 'optsch_cup_update_availability':{let r=x?.roster.find(r=>r.ref===a.p_ref)||x?.entries.find(e=>e.id===a.p_ref);if(!r||!admin(c)&&r.name!==state.profile.display_name)return fail('Geen toegang');r.availability=a.p_availability;break}
 case 'optsch_supercup_date_state':return ok(dateState());
 case 'optsch_supercup_submit_dates':{if(!approved()||state.actor>7||t.supercup_editions[0].event_date)return fail('Geen open datumkeuze voor deze speler');state.votes[state.actor]={dates:a.p_dates,time:a.p_start_time};const v=Object.values(state.votes);if(v.length>=7){const common=v[0].dates.filter(d=>v.every(b=>b.dates.includes(d)));{let times=v.map(b=>b.time||'20:00').map(h=>Number(h.split(':')[0])*60+Number(h.split(':')[1])),min=Math.round(times.reduce((s,n)=>s+n,0)/times.length/15)*15;t.supercup_editions[0].event_date=common.includes('2027-12-04')||!common.length?'2027-12-04':common.sort((a,b)=>Math.abs(Date.parse(a)-Date.parse('2027-12-04'))-Math.abs(Date.parse(b)-Date.parse('2027-12-04'))||a.localeCompare(b))[0];t.supercup_editions[0].start_time=String(Math.floor(min/60)).padStart(2,'0')+':'+String(min%60).padStart(2,'0')}}out=dateState();break}
 case 'optsch_supercup_reschedule':if(!admin('supercup'))return fail('Geen beheerrechten');t.supercup_editions[0].event_date=a.p_date;break;
 case 'optsch_supercup_funding':return ok({year:2027,total:0,ranking_period_count:4,ranking_period_champions:4,ranking_total:0,osc_total:0});
 case 'optsch_supercup_extra_results':return ok({players,results:[]});
 case 'supercup_save_results':if(!admin('supercup'))return fail('Geen beheerrechten');for(const r of a.p_results||[]){const q=t.supercup_qualifiers.find(q=>String(q.id)===String(r.id));if(q)q.finish_position=r.position}t.supercup_editions[0].status='afgerond';break;
 case 'optsch_supercup_withdraw_2027':if(!admin('supercup'))return fail('Geen beheerrechten');t.supercup_qualifiers=t.supercup_qualifiers.filter(q=>String(q.player_id)!==String(a.p_player_id));break;
 case 'optsch_my_profile_dashboard':return ok({profile:profile(),ranking:[],osc:[],supercup:[],ohc:[],links:[],requests:state.requests||[]});
 case 'optsch_update_my_profile':Object.assign(state.profile,{first_name:a.p_first_name,last_name:a.p_last_name,display_name:[a.p_first_name,a.p_last_name].filter(Boolean).join(' ')});break;
 case 'optsch_my_competition_history':return ok({linked:{ranking:true,osc:true,ohc:true},ranking:[{year:2027,active:true,best_results_count:24,results:t.round_results.filter(r=>r.player_id===state.actor).map(r=>({...r,round:r.round_number}))}],osc:[],ohc:[],supercup:[]});
 case 'optsch_xp_rankings':return ok({reference_year:2027,all_time:players.map((p,i)=>({name:p.name,player_id:p.id,position:i+1,xp:300-i*5,raw_xp:300-i*5,mine:i+1===state.actor})),seasonal:[]});
 case 'optsch_notifications_state':return ok({inbox:state.notices,unread:state.notices.filter(n=>!n.read_at).length,can_announce:admin('general'),categories:['ranking','osc','ohc','supercup','general'].map(scope=>({scope,code:scope+'_test',label:scope+' meldingen',enabled:state.prefs?.[scope+'_test']!==false})),reminders:[]});
 case 'optsch_notification_read':state.notices.filter(n=>!a.p_event_key||n.event_key===a.p_event_key).forEach(n=>n.read_at=now());break;
 case 'optsch_notification_preference':(state.prefs||={})[a.p_code]=a.p_enabled;break;
 case 'optsch_notification_announce':if(!admin('general'))return fail('Geen beheerrechten');notice(a.p_title,a.p_body,a.p_path);break;
 case 'optsch_notification_test':notice('Testmelding','Lokale testmelding','/meldingen/');break;
 case 'optsch_notification_device_status':return ok(false);
 case 'optsch_account_removal_status':return ok({pending:false,current_choice:state.choice});
 case 'optsch_begin_account_removal':state.removalChallenge=id();save();return ok(state.removalChallenge);
 case 'optsch_execute_account_removal':if(a.p_challenge!==state.removalChallenge||a.p_confirmation!=='VERWIJDER MIJN ACCOUNT'||!a.p_acknowledge_reset)return fail('Bevestiging ongeldig');state.removalChallenge=null;state.signed=false;state.role='viewer';state.profile={first_name:'',last_name:'',display_name:'Verwijderde testspeler',email:'deleted@example.invalid'};state.terms=false;state.privacy=false;save();return ok(true);
 case 'optsch_request_profile_link':(state.requests||=[]).push({source:a.p_source,status:'pending',id:id()});break;
 case 'optsch_approve_guest':if(!admin('general'))return fail('Geen beheerrechten');state.guestApproved=true;break;
 case 'optsch_competition_season_draft':{const p=(t.optsch_joint_season_plans||[]).find(p=>p.status==='concept');return ok({next_year:2027,can_create:admin('admin'),draft:p?{year:p.year,revision:p.revision,settings:p.settings[c]}:null})}
 case 'optsch_save_joint_plan_checked':{if(!admin('admin'))return fail('Geen beheerrechten');let plan=(t.optsch_joint_season_plans||=[]).find(p=>p.year===a.p_year);if(!plan){plan={id:id(),year:a.p_year,status:'concept',revision:0};t.optsch_joint_season_plans.push(plan)}Object.assign(plan,{settings:a.p_settings,calendar:a.p_calendar,revision:plan.revision+1});state.approvals={};out={id:plan.id,revision:plan.revision};break}
 case 'optsch_save_competition_season_draft':{if(!admin(c))return fail('Geen beheerrechten');const p=(t.optsch_joint_season_plans||[]).find(p=>p.year===a.p_year);if(!p)return fail('Maak eerst een conceptseizoen');p.settings[c]=a.p_settings;p.revision++;state.approvals={};out={revision:p.revision};break}
 case 'optsch_joint_approval_status':{const k=a.p_year+':'+a.p_operation, required=['ranking','osc','supercup'].map((comp,i)=>({competition:comp,name:players[i+1].name,approved:!!state.approvals?.[k]?.[comp],my_approval:admin(comp)||state.role==='season_approver'}));return ok({year:a.p_year,operation:a.p_operation,required,all_approved:required.every(x=>x.approved)})}
 case 'optsch_decide_joint_season_checked':{if(!admin(c)&&state.role!=='season_approver')return fail('Geen beheerrechten');const key=a.p_year+':'+a.p_operation;(state.approvals||={})[key]||={};state.approvals[key][c]=a.p_approve;break}
 case 'optsch_activate_joint_plan':case 'optsch_archive_joint_plan':{if(!admin('admin'))return fail('Geen hoofdbeheerder');const p=(t.optsch_joint_season_plans||[]).find(p=>p.year===a.p_year),op=name.includes('activate')?'start':'archive';if(!p||!['ranking','osc','supercup'].every(c=>state.approvals?.[a.p_year+':'+op]?.[c]))return fail('Ontbrekende goedkeuringen');p.status=op==='start'?'active':'archived';out={ranking_rounds:p.settings?.ranking?.round_count||34,osc_qualifiers:4};break}
 case 'optsch_osc_qualification_calendar':return ok({definitive:false,days:[],entries:[]});
 case 'optsch_player_link_choices':return ok(players);
 case 'optsch_pending_alias_reviews':case 'optsch_profile_link_queue':case 'optsch_profile_link_candidates':case 'optsch_external_identity_candidates':case 'optsch_unlinked_registered_accounts':return ok([]);
 case 'optsch_central_player_register':return ok(players);
 default:return fail('Deze serverfunctie is nog niet nagebootst in de testomgeving: '+name);
 }
 save();return ok(out??null)
}
function createClient(){return {auth:auth(),from:t=>new Query(t),rpc:async(n,a)=>{try{return rpc(n,a)}catch(e){return fail(e.message)}},channel(){const c={on:()=>c,subscribe:f=>{if(f)queueMicrotask(()=>f('SUBSCRIBED'));return c},unsubscribe:async()=>{}};return c},removeChannel:async()=>{},getChannels:()=>[]}}
async function cashFetch(input,options={}){
 const u=new URL(typeof input==='string'?input:input.url,location.href);
 if(u.origin!=='https://optsch-test.invalid')return new Response(JSON.stringify({message:'Externe verbinding uitgeschakeld in de testomgeving'}),{status:403});
 const response=r=>new Response(r.data===null?'null':JSON.stringify(r.error||r.data),{status:r.error?400:200,headers:{'Content-Type':'application/json'}});
 const method=(options.method||'GET').toUpperCase(),b=options.body?JSON.parse(options.body):{};
 if(u.pathname==='/auth/v1/user')return response(ok(user()));
 if(u.pathname==='/auth/v1/token'){if(u.searchParams.get('grant_type')==='password'){const a=await auth().signInWithPassword(b);if(a.error)return response(a)}return response(ok({...session(),expires_in:3600}))}
 if(u.pathname.startsWith('/rest/v1/rpc/'))return response(rpc(u.pathname.split('/').pop(),b));
 if(u.pathname.startsWith('/rest/v1/')){
  const table=u.pathname.split('/').pop();if(table.startsWith('cashgame_')&&!admin('cashgame')&&!['cashgame_month_settlements','cashgame_month_approvals'].includes(table))return response(fail('Geen C-gamebeheerrechten'));
  const q=new Query(table);for(const [k,v] of u.searchParams){if(k==='limit')q.limit(Number(v));else if(k==='order'){for(const item of v.split(',')){const [key,dir]=item.split('.');q.order(key,{ascending:dir!=='desc'})}}else if(k==='select'||k==='on_conflict')continue;else if(v.startsWith('eq.'))q.eq(k,v.slice(3));else if(v.startsWith('in.('))q.in(k,v.slice(4,-1).split(','));else if(v.startsWith('gte.'))q.gte(k,v.slice(4));else if(v.startsWith('lte.'))q.lte(k,v.slice(4))}
  if(method==='POST')q.upsert(b,{onConflict:u.searchParams.get('on_conflict')||'id'}).select('*');else if(method==='PATCH')q.update(b).select('*');else if(method==='DELETE')q.delete();return response(q.execute())
 }
 return response(fail('Deze C-game testfunctie is nog niet nagebootst'));
}
g.OPTSCHMockClient={createClient,reset(){state=seed();save()},state:()=>clone(state),role(r){state.role=r;state.signed=true;save()},actor(n){state.actor=n;const p=players[n-1];state.profile={...state.profile,display_name:p.name,first_name:p.name.split(' ')[0],last_name:p.name.split(' ').slice(1).join(' '),ranking_player_id:n,player_id:n};state.signed=true;save()}};
g.supabase={createClient};
if(typeof document!=='undefined'){
 // Scope every storage operation to the demo; never clear production storage.
 const prefix='optsch-demo-storage:', original={get:Storage.prototype.getItem,set:Storage.prototype.setItem,remove:Storage.prototype.removeItem,key:Storage.prototype.key};
 const scoped=k=>k===KEY?KEY:prefix+k;
 Storage.prototype.getItem=function(k){return original.get.call(this,scoped(k))};
 Storage.prototype.setItem=function(k,v){return original.set.call(this,scoped(k),v)};
 Storage.prototype.removeItem=function(k){return original.remove.call(this,scoped(k))};
 Storage.prototype.clear=function(){for(let i=this.length-1;i>=0;i--){const k=original.key.call(this,i);if(k===KEY||k?.startsWith(prefix))original.remove.call(this,k)}};
 if(location.pathname.includes('/test/cashgame/')){
  g.fetch=cashFetch;
  if(state.signed)localStorage.setItem('cashgame-optsch-auth-v2',JSON.stringify({...session(),expires_at:Date.now()+3600000}));
 }
 const mount=()=>{const el=document.createElement('aside');el.style.cssText='position:relative;z-index:9999;background:#3d3015;color:#fff4d6;padding:10px 16px;display:flex;flex-wrap:wrap;gap:12px;align-items:center;font:600 14px system-ui';el.innerHTML='<strong>TEST · uitsluitend fictieve gegevens</strong><a style="color:inherit" href="/test/">Home</a><label>Rol <select aria-label="Testrol"></select></label><label>Testspeler <select aria-label="Testspeler"></select></label><button type="button">Testgegevens herstellen</button><small>Testlogin: alex@example.invalid / Test1234!</small>';const select=el.querySelector('select');for(const r of roles){let opt=document.createElement('option');opt.value=r;opt.textContent=r;select.append(opt)}select.value=state.role;const actorSelect=el.querySelectorAll('select')[1];players.forEach(p=>{const o=document.createElement('option');o.value=p.id;o.textContent=p.name;actorSelect.append(o)});actorSelect.value=state.actor||1;actorSelect.onchange=()=>{g.OPTSCHMockClient.actor(Number(actorSelect.value));location.reload()};select.onchange=()=>{g.OPTSCHMockClient.role(select.value);location.reload()};el.querySelector('button').onclick=()=>{if(confirm('Alle fictieve gegevens terugzetten?')){g.OPTSCHMockClient.reset();location.href='/test/'}};document.body.prepend(el)};
 document.addEventListener('DOMContentLoaded',mount);
 // No service worker, push, external navigation, or network in the test copy.
 try{Object.defineProperty(navigator,'serviceWorker',{value:undefined})}catch{}
 document.addEventListener('click',e=>{const a=e.target.closest('a[href]');if(!a)return;let u=new URL(a.href,location.href);if(u.origin!==location.origin||!u.pathname.startsWith('/test/')){e.preventDefault();if(u.origin===location.origin)location.href='/test'+u.pathname+u.search+u.hash;else alert('Externe link is uitgeschakeld in de testomgeving.')}},true)
}
})(globalThis);
