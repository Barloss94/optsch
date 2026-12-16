// OPTSCH conceptkalender: de zesdaagse cyclus is het uitgangspunt.
// Er worden geen afspraken definitief gemaakt door deze generator.
// De officiële activatie wordt afzonderlijk en server-side gecontroleerd.

export const DAY_MS=86400000;
export function day(iso){return new Date(iso+'T12:00:00Z');}
export function iso(value){return new Date(value).toISOString().slice(0,10);}
export function addDays(value,amount){return iso(day(value).getTime()+amount*DAY_MS);}
export function diffDays(a,b){return Math.round((day(a)-day(b))/DAY_MS);}
export function lastSaturdayNovember(year){
 let d=`${year}-11-30`;
 while(day(d).getUTCDay()!==6)d=addDays(d,-1);
 return d;
}
export function summerSaturday(year){
 let d=`${year}-07-20`;
 while(day(d).getUTCDay()!==6)d=addDays(d,1);
 return d;
}
function easter(year){
 // Meeus/Jones/Butcher - Gregoriaanse paasdatum.
 const a=year%19,b=Math.floor(year/100),c=year%100,d=Math.floor(b/4),e=b%4;
 const f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3);
 const h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4;
 const l=(32+2*e+2*i-h-k+7*100)%7,m=Math.floor((a+11*h+22*l)/451);
 const month=Math.floor((h+l-7*m+114)/31),date=((h+l-7*m+114)%31)+1;
 return `${year}-${String(month).padStart(2,'0')}-${String(date).padStart(2,'0')}`;
}
export function prohibitedDates(year){
 const easterSunday=easter(year),pentecost=addDays(easterSunday,49);
 return new Set([easterSunday,addDays(easterSunday,1),
   pentecost,addDays(pentecost,1),`${year}-05-05`,
   `${year}-12-24`,`${year}-12-25`,`${year}-12-26`,
   `${year}-12-31`,`${year}-01-01`]);
}
export function maximumOscQualificationDays(maxPlayers=63){const n=Number(maxPlayers);if(!Number.isInteger(n)||n<9||n>63)throw Error('De OSC-kalender ondersteunt 9–63 deelnemers.');return Math.max(4,Math.ceil(n/9));}
export function defaultSettings(year){
 const start=summerSaturday(year);
 return {
   ranking:{...(year===2027?{regulation_version:2027,direct_period_finalists:true,period_bonus_stack:2000,summer_before_double:false,summer_after_double:false}:{}),copy_players:true,buy_in:7.5,final_pot_contribution:2.5,best_results_count:year===2027?24:22,round_count:34,cycle_days:6,special_multiplier:2,summer_before_format:'pending',summer_after_format:'pending',max_finalists:27,max_waitlist:5,base_final_stack:20000,total_final_stack:1350000},
   osc:{qualifiers:7,buy_in:15,max_players:63,costs:0,round_pot_percentages:[25,20,10,45],preliminary_payout_percentages:year>=2027?[70,30,0]:[50,30,20],final_payout_percentages:[25,16.5,12.5,10.5,8.5,7.5,7,6.5,6]},
   supercup:{event_date:'',...(year===2027?{qualification_sources:[{key:'ranking',label:'Rankingseizoen'},{key:'osc',label:'OSC'},...[1,2,3,4].map(n=>({key:'ranking_period_'+n,label:'Rankingperiode '+n})),{key:'ranking_finale',label:'Rankingfinale'}]}:{})},
   calendar:{cycle_start:`${year}-02-08`,summer_start:addDays(start,1),summer_end:addDays(start,28)}
 };
}
// Conceptregels worden vóór de gezamenlijke kalender vastgelegd.
export function planningWindow(year,cfg,module){
 const final=lastSaturdayNovember(year);
 const defaults={ranking:[year+'-02-01',year+'-11-30'],osc:[year+'-03-01',addDays(final,-7)],supercup:[addDays(final,1),addDays(final,14)]};
 const [start,end]=defaults[module];const value=cfg?.[module]||{};return {start:value.play_start_date||start,end:value.play_end_date||end};
}
export function windowErrors(year,cfg){const errors=[];const dateOk=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&iso(day(d))===d;for(const [module,label] of [['ranking','Ranking'],['osc','OSC'],['supercup','Supercup']]){const {start,end}=planningWindow(year,cfg,module);if(!dateOk(start)||!dateOk(end)||start>end||start.slice(0,4)!==String(year)||end.slice(0,4)!==String(year))errors.push(label+': kies een geldige begin- en einddatum in het seizoenjaar.');}return errors;}
export function draftSettings(year){
 const cfg=defaultSettings(year);
 if(globalThis.OPTSCHMockClient)for(const m of ['ranking','osc','supercup']){const w=planningWindow(year,cfg,m);Object.assign(cfg[m],{play_start_date:w.start,play_end_date:w.end});}
 if(year===2027)Object.assign(cfg.ranking,{regulation_version:2027,direct_period_finalists:true,period_bonus_stack:2000,summer_before_double:false,summer_after_double:false});
 // De voorgestelde 2027-indeling is gebaseerd op de reeds besproken 34 rondes.
 // Voor andere jaren stelt de Rankingbeheerder zelf de periode-indeling vast.
 cfg.ranking.periods=year===2027?[[1,2,3,4,5,6,7,8],[9,10,11,12,13,14,15,16],[17,18,19,22,23,24,25,26],[27,28,29,30,31,32,33,34]].map(rounds=>({rounds,best:6})):[];
 return cfg;
}
const rankingTypes=new Set(['ranking','team_event']);
const label={ranking:'Ranking',team_event:'Team Event',osc_qual:'OSC-kwalificatie',
  osc_quarter:'OSC-kwartfinale',osc_semi:'OSC-halve finale',
  osc_final:'OSC-finale',ranking_final:'Rankingfinale'};
export function eventLabel(event){if(event.special_slot)return (event.special_name||'Speciale ronde (nog in te vullen)')+' · '+(event.special_slot==='before'?'vóór':'na')+' zomerstop';if(event.period_end)return 'Ranking · Periodeafsluiting '+event.period_end+' (×2)';return label[event.type]||event.type;}
function available(date,events,blocked,summerStart,summerEnd,minimumGap=2){
 if(blocked.has(date)||date>=summerStart&&date<=summerEnd)return false;
 return events.every(e=>Math.abs(diffDays(date,e.date))>=minimumGap);
}
function pickExtra(year,month,target,events,blocked,summerStart,summerEnd,min='',max='9999-12-31'){
 const selected=[];
 for(let d=1;d<=31;d++){
   const s=`${year}-${String(month).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
   if(day(s).getUTCMonth()!==month-1)continue;
   if(s>=min&&s<=max&&available(s,events,blocked,summerStart,summerEnd))selected.push(s);
 }
 selected.sort((a,b)=>Math.abs(diffDays(a,target))-Math.abs(diffDays(b,target))||a.localeCompare(b));
 return selected[0]||null;
}
function assignDates(slots,month,count){
 const list=slots.filter(e=>e.date.slice(5,7)===String(month).padStart(2,'0'));
 const indexes=list.length>=5?[0,1,3,4]:[0,1,2,3];
 return indexes.slice(0,count).map(i=>list[i]).filter(Boolean);
}
export function generateSchedule(year,settings){
 const cfg=settings||defaultSettings(year);
 const boundsErrors=windowErrors(year,cfg);if(boundsErrors.length)return {events:[],issues:boundsErrors};
 const rankWindow=planningWindow(year,cfg,'ranking'),oscWindow=planningWindow(year,cfg,'osc'),inWindow=(d,w)=>d>=w.start&&d<=w.end;
 const target=Number(cfg.ranking.round_count??34),cycle=Number(cfg.ranking.cycle_days??6);
 if(!Number.isInteger(target)||target<1||target>70||!Number.isInteger(cycle)||cycle<1||cycle>14)return {events:[],issues:['Ongeldige Rankingkalenderinstellingen.']};
 const summerStart=cfg.calendar.summer_start,summerEnd=cfg.calendar.summer_end;
 const oscFinal=addDays(lastSaturdayNovember(year),-7);
 const lastPreFinal=addDays(oscFinal,-3); // minimaal twee geheel vrije dagen
 const blocked=prohibitedDates(year);
 const events=[],issues=[];
 const first=cfg.calendar.cycle_start||`${year}-02-08`;
 if(day(first).getUTCFullYear()!==year||first<`${year}-02-01`)issues.push('De cyclusstart ligt buiten de toegestane periode.');
 for(let d=first;d<=lastPreFinal;d=addDays(d,cycle)){
   if(d>=summerStart&&d<=summerEnd)continue;
   let date=d;
   if(blocked.has(date)||events.some(e=>e.date===date)){
     const offsets=[-1,1,-2,2];
     const found=offsets.map(v=>addDays(d,v)).find(candidate=>candidate>=`${year}-02-01`&&
       candidate<=lastPreFinal&&available(candidate,events,blocked,summerStart,summerEnd,2));
     if(!found){issues.push('Cyclusdag '+d+' kan niet worden verplaatst.');continue;}
     date=found;
   }
   events.push({date,type:'ranking',source:date===d?'cycle':'cycle-shift'});
 }
 const reservedBefore=events.filter(e=>e.date<summerStart&&inWindow(e.date,rankWindow)).at(-1)?.date;
 const reservedAfter=events.find(e=>e.date>summerEnd&&inWindow(e.date,rankWindow))?.date;
 const reserved=new Set([reservedBefore,reservedAfter].filter(Boolean));
 if(!reservedBefore||!reservedAfter)issues.push('Geen cyclusdag vóór of na de zomerstop beschikbaar.');
 const phaseConfig=[{month:3,n:4,type:'osc_qual'},{month:6,n:4,type:'osc_quarter'},{month:9,n:2,type:'osc_semi'}];
 for(const p of phaseConfig){
   const selected=assignDates(events.filter(e=>!reserved.has(e.date)&&inWindow(e.date,oscWindow)),p.month,p.n);
   selected.forEach(e=>{e.type=p.type;});
   for(let i=selected.length;i<p.n;i++){
     const targetDay=Math.round((i+1)*28/(p.n+1));
     const preferred=`${year}-${String(p.month).padStart(2,'0')}-${String(targetDay).padStart(2,'0')}`;
     const date=pickExtra(year,p.month,preferred,events,blocked,summerStart,summerEnd,oscWindow.start,oscWindow.end);
     if(!date){issues.push('Onvoldoende ruimte voor '+eventLabel({type:p.type})+'.');break;}
     events.push({date,type:p.type,source:'extra'});
   }
 }
 let q;try{q=maximumOscQualificationDays(cfg.osc.max_players??63);}catch(error){return {events:[],issues:[error.message]};}
 for(let n=4;n<Math.max(4,Math.min(q,7));n++){
   const targets=[`${year}-03-24`,`${year}-04-06`,`${year}-04-12`];
   const preferred=targets[n-4];
   const month=n===4?3:4;
   const candidate=pickExtra(year,month,preferred,events,blocked,summerStart,summerEnd,oscWindow.start,oscWindow.end);
   if(!candidate){issues.push('Geen extra OSC-datum gevonden in '+(month===3?'maart':'april')+'.');continue;}
   events.push({date:candidate,type:'osc_qual',source:'extra'});
 }
 // Bij latere seizoenstart of een feestdag zijn mogelijk aanvullende Rankingdagen nodig.
 // Die worden expliciet als extra gemarkeerd; het ingestelde aantal blijft leidend.
 for(let i=events.length-1;i>=0;i--)if(rankingTypes.has(events[i].type)&&!inWindow(events[i].date,rankWindow))events.splice(i,1);
 let rankingCount=events.filter(e=>rankingTypes.has(e.type)).length;
 const wants=target-rankingCount;
 if(wants>0){
   const candidateMonths=[4,10,2,5,7,9,11];
   for(let i=0;i<wants;i++){
     let candidates=[];
     for(const month of candidateMonths){
       for(let d=1;d<=31;d++){
         const date=`${year}-${String(month).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
         if(day(date).getUTCMonth()!==month-1||date<first||date>lastPreFinal||!inWindow(date,rankWindow))continue;
         if(reservedBefore&&date>reservedBefore&&date<summerStart||reservedAfter&&date>summerEnd&&date<reservedAfter)continue;
         if(available(date,events,blocked,summerStart,summerEnd,3)){
           const monthCount=events.filter(e=>e.date.startsWith(`${year}-${String(month).padStart(2,'0')}`)).length;
           candidates.push({date,weight:monthCount*100+Math.abs(d-15)});
         }
       }
     }
     candidates.sort((a,b)=>a.weight-b.weight||a.date.localeCompare(b.date));
     if(!candidates.length){issues.push('Onvoldoende ruimte voor '+target+' Rankingrondes.');break;}
     events.push({date:candidates[0].date,type:'ranking',source:'extra'});
   }
   if(wants>0)issues.push(wants+' extra Rankingdatum(s) nodig buiten de ingestelde speelcyclus; controleer de verdeling.');
 }else if(wants<0){
   for(let i=0;i<-wants;i++){
     const candidates=events.filter(e=>e.type==='ranking'&&!reserved.has(e.date)).map(e=>({e,density:events.filter(x=>x.type==='ranking'&&x.date.slice(0,7)===e.date.slice(0,7)).length})).sort((a,b)=>b.density-a.density||b.e.date.localeCompare(a.e.date));
     if(!candidates.length)break;events.splice(events.indexOf(candidates[0].e),1);
   }
   issues.push((-wants)+' Rankingcyclusdagen weggelaten om het ingestelde aantal te bereiken.');
 }
 if(inWindow(oscFinal,oscWindow))events.push({date:oscFinal,type:'osc_final',source:'final'});else issues.push('De vaste OSC-finale valt buiten de ingestelde speelperiode.');
 const rf=lastSaturdayNovember(year);if(inWindow(rf,rankWindow))events.push({date:rf,type:'ranking_final',source:'final'});else issues.push('De vaste Rankingfinale valt buiten de ingestelde speelperiode.');
 events.sort((a,b)=>a.date.localeCompare(b.date)||a.type.localeCompare(b.type));
 applyRankingRoundRules(events,cfg);
 return {events,issues};
}
export function applyRankingRoundRules(events,cfg){
 const ranks=events.filter(e=>rankingTypes.has(e.type)).sort((a,b)=>a.date.localeCompare(b.date));
 const before=ranks.filter(e=>e.date<cfg.calendar.summer_start).at(-1);
 const after=ranks.find(e=>e.date>cfg.calendar.summer_end);
 ranks.forEach((e,i)=>{e.round=i+1;e.type='ranking';e.double_points=false;delete e.special_slot;delete e.special_name;delete e.period_end;});
 const rules=cfg.ranking;
 for(const [slot,event] of [['before',before],['after',after]]){
   if(!event)continue;
   event.special_slot=slot;
   const name=String(rules['summer_'+slot+'_name']||'').trim();
   if(name)event.special_name=name;
   if(rules['summer_'+slot+'_format']==='team_event')event.type='team_event';
   event.double_points=Number(rules.regulation_version)===2027?false:rules['summer_'+slot+'_double']===true;
 }
 if(!Array.isArray(rules.periods)){
   const remaining=ranks.filter(e=>!e.special_slot).map(e=>e.round);
   const count=Math.min(4,remaining.length);
   rules.periods=Array.from({length:count},(_,i)=>{
     const rounds=remaining.slice(Math.floor(i*remaining.length/count),Math.floor((i+1)*remaining.length/count));
     return {rounds,best:Math.min(rounds.length,6)};
   });
 }
 rules.special_multiplier=2;
 delete rules.double_every;
 (rules.periods||[]).forEach((p,i)=>{
   const e=ranks.find(x=>x.round===Math.max(...p.rounds.map(Number)));
   if(e&&!e.special_slot){e.period_end=i+1;e.double_points=true;}
 });
 return events;
}
export function validateSchedule(year,settings,events){
 const errors=windowErrors(year,settings),notes=[],group={};
 if(!Array.isArray(events)){return {errors:['Kalender ontbreekt.'],notes:[]};}
 const summerStart=settings?.calendar?.summer_start,summerEnd=settings?.calendar?.summer_end;
 if(!summerStart||!summerEnd||diffDays(summerEnd,summerStart)!==27)errors.push('De zomerstop moet precies 28 dagen duren.');
 const blocked=prohibitedDates(year), seen=new Set();
 const dateLike=/^\d{4}-\d{2}-\d{2}$/;
 for(const event of events){
   group[event.type]=(group[event.type]||0)+1;
   if(!dateLike.test(event.date||'')||day(event.date).getUTCFullYear()!==year){errors.push('Ongeldige datum bij '+eventLabel(event));continue;}
   if(seen.has(event.date))errors.push('Dubbele speeldatum: '+event.date);
   seen.add(event.date);
   if(blocked.has(event.date))errors.push('Feestdag uitgesloten: '+event.date);
   if(event.date>=summerStart&&event.date<=summerEnd)errors.push('Speeldatum in zomerstop: '+event.date);
   if(event.date<`${year}-02-01`||event.date>`${year}-11-30`)errors.push('Datum buiten seizoen: '+event.date);
   const module=event.type.startsWith('osc_')?'osc':'ranking',w=planningWindow(year,settings,module);if(event.date<w.start||event.date>w.end)errors.push(eventLabel(event)+' valt buiten de ingestelde speelperiode: '+event.date);
 }
 const target=Number(settings.ranking.round_count??34);
 const ranks=events.filter(e=>rankingTypes.has(e.type)),qual=events.filter(e=>e.type==='osc_qual');
 if(ranks.length!==target)errors.push('Er moeten precies '+target+' Rankingrondes zijn ('+ranks.length+' gevonden).');

 if((group.osc_quarter||0)!==4||(group.osc_semi||0)!==2)errors.push('OSC vereist 4 kwartfinales en 2 halve finales.');
 try{if(qual.length!==maximumOscQualificationDays(settings.osc.max_players??63))errors.push('Reserveer het maximale aantal OSC-kwalificatiedagen op basis van de deelnemerslimiet.');}catch(error){errors.push(error.message);}
 if((group.osc_final||0)!==1||(group.ranking_final||0)!==1)errors.push('De beide finales moeten voorkomen.');
 const ids=ranks.map(e=>Number(e.round));
 if(new Set(ids).size!==target||ids.some(x=>x<1||x>target||!Number.isInteger(x)))errors.push('Rankingronde-nummers zijn niet uniek 1–'+target+'.');
 const expected=JSON.parse(JSON.stringify(events)),cfg=JSON.parse(JSON.stringify(settings));
 applyRankingRoundRules(expected,cfg);
 const expectedRanks=expected.filter(e=>rankingTypes.has(e.type));
 const before=expectedRanks.find(e=>e.special_slot==='before'),after=expectedRanks.find(e=>e.special_slot==='after');
 if(!before||!after)errors.push('Er moet een Rankingronde vóór en na de zomerstop zijn.');
 const cycle=Number(settings.ranking.cycle_days??6),start=settings.calendar.cycle_start||`${year}-02-08`;
 if(Number.isInteger(cycle)&&cycle>0&&cycle<=14&&dateLike.test(start)&&dateLike.test(summerStart||'')&&dateLike.test(summerEnd||'')){
   const deltaBefore=diffDays(addDays(summerStart,-1),start);
   const deltaAfter=diffDays(addDays(summerEnd,1),start);
   const expectedBefore=addDays(start,Math.floor(deltaBefore/cycle)*cycle);
   const expectedAfter=addDays(start,Math.ceil(deltaAfter/cycle)*cycle);
   for(const [event,wanted,side] of [[before,expectedBefore,'vóór'],[after,expectedAfter,'na']]){
     if(!event)continue;
     // Alleen een noodzakelijke feestdagcorrectie mag afwijken van de cyclus.
     const validShift=blocked.has(wanted)&&Math.abs(diffDays(event.date,wanted))<=2&&!blocked.has(event.date);
     if(event.date!==wanted&&!validShift)errors.push('Speciale ronde '+side+' de zomerstop moet op de cyclusdag '+wanted+' vallen.');
   }
 }

 const specialRounds=new Set([before?.round,after?.round]);
 const periodRounds=new Set();
 for(const p of cfg.ranking.periods||[]){
   if(!Array.isArray(p.rounds)||!p.rounds.length){errors.push('Een periode moet rondes bevatten.');continue;}
   for(const r of p.rounds){if(specialRounds.has(Number(r)))errors.push('De speciale zomerrondes vallen buiten de periodes.');if(periodRounds.has(Number(r))||!ids.includes(Number(r)))errors.push('Ongeldige of dubbele ronde in een periode.');periodRounds.add(Number(r));}
 }
 for(const e of ranks){
   const x=expectedRanks.find(r=>r.round===e.round);
   if(!x||x.date!==e.date||x.type!==e.type||x.double_points!==Boolean(e.double_points)||x.special_slot!==e.special_slot||x.special_name!==e.special_name||x.period_end!==e.period_end)errors.push('Ronde '+e.round+': pas de periode- en zomerregels opnieuw toe.');
 }
 if(before&&after)notes.push('De twee speciale rondes rond de zomerstop tellen niet mee voor een periode; hun invulling kan later worden bepaald.');
 for(const e of qual)if(!['03','04'].includes(e.date.slice(5,7)))errors.push('OSC-kwalificatie buiten maart/april: '+e.date);
 const march=qual.filter(e=>e.date.slice(5,7)==='03').length;
 if(march>5)errors.push('Maximaal 5 kwalificaties in maart.');
 if(qual.length>5&&!qual.some(e=>e.date.slice(5,7)==='04'))errors.push('Bij 6/7 OSC-kwalificaties moeten ook dagen in april staan.');
 for(const e of events.filter(e=>e.type==='osc_quarter'))if(e.date.slice(5,7)!=='06')errors.push('OSC-kwartfinale niet in juni: '+e.date);
 for(const e of events.filter(e=>e.type==='osc_semi'))if(e.date.slice(5,7)!=='09')errors.push('OSC-halve finale niet in september: '+e.date);
 const oscFinal=events.find(e=>e.type==='osc_final')?.date;
 const rankingFinal=events.find(e=>e.type==='ranking_final')?.date;
 if(oscFinal&&rankingFinal){
   if(oscFinal!==addDays(rankingFinal,-7)||rankingFinal!==lastSaturdayNovember(year))
     errors.push('OSC-finale moet de zaterdag vóór de Rankingfinale vallen (laatste zaterdag november).');
   if(events.some(e=>e.date>oscFinal&&e.date<rankingFinal))errors.push('Er mag niets tussen de twee finales worden gespeeld.');
   if(events.some(e=>!['osc_final','ranking_final'].includes(e.type)&&diffDays(oscFinal,e.date)>0&&diffDays(oscFinal,e.date)<3))
     errors.push('Vóór OSC-finale moeten twee volledige dagen vrij zijn.');
 }
 const cw=planningWindow(year,settings,'supercup'),rf=lastSaturdayNovember(year);if(cw.start>addDays(rf,14)||cw.end<addDays(rf,1))errors.push('De Supercup-speelperiode overlapt niet met de 14 dagen na de Rankingfinale.');
 const phases=['osc_qual','osc_quarter','osc_semi','osc_final'];
 const datesFor=type=>events.filter(e=>e.type===type).map(e=>e.date).sort();
 for(let i=0;i<phases.length-1;i++){
   const a=datesFor(phases[i]),b=datesFor(phases[i+1]);
   if(a.length&&b.length&&a.at(-1)>=b[0])errors.push('OSC-fases staan niet in chronologische volgorde.');
 }
 for(const e of events.filter(e=>e.source==='extra'&&e.type!=='team_event')){
   const nearest=Math.min(...events.filter(other=>other!==e).map(other=>Math.abs(diffDays(e.date,other.date))));
   if(nearest<2)errors.push('Extra toernooi op '+e.date+' heeft geen volledige vrije dag ertussen.');
 }
 const extraRank=events.filter(e=>e.type==='ranking'&&e.source==='extra').length;
 if(extraRank)notes.push(extraRank+' Rankingronde(s) vallen buiten de ingestelde speelcyclus; controleer de spreiding.');
 notes.push('OSC-kwalificatiedagen zijn voorlopig gereserveerd. Na sluiting van de inschrijving bepaalt de loting welke dagen nodig zijn. Extra dagen buiten de cyclus vervallen bij voorkeur.');
 return {errors:[...new Set(errors)],notes};
}
