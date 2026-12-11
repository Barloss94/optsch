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
export function defaultSettings(year){
 const start=summerSaturday(year);
 return {
   ranking:{copy_players:true,buy_in:7.5,final_pot_contribution:2.5,best_results_count:22,round_count:34,cycle_days:6,double_every:5,max_finalists:27,max_waitlist:5,base_final_stack:20000,total_final_stack:1350000},
   osc:{qualifiers:5,buy_in:15,max_players:63,costs:0,round_pot_percentages:[25,20,10,45],preliminary_payout_percentages:[50,30,20],final_payout_percentages:[25,16.5,12.5,10.5,8.5,7.5,7,6.5,6]},
   supercup:{event_date:''},
   calendar:{cycle_start:`${year}-02-08`,summer_start:addDays(start,1),summer_end:addDays(start,28)}
 };
}
const rankingTypes=new Set(['ranking','team_event']);
const label={ranking:'Ranking',team_event:'Team Event',osc_qual:'OSC-kwalificatie',
  osc_quarter:'OSC-kwartfinale',osc_semi:'OSC-halve finale',
  osc_final:'OSC-finale',ranking_final:'Rankingfinale'};
export function eventLabel(event){return label[event.type]||event.type;}
function available(date,events,blocked,summerStart,summerEnd,minimumGap=2){
 if(blocked.has(date)||date>=summerStart&&date<=summerEnd)return false;
 return events.every(e=>Math.abs(diffDays(date,e.date))>=minimumGap);
}
function pickExtra(year,month,target,events,blocked,summerStart,summerEnd){
 const selected=[];
 for(let d=1;d<=31;d++){
   const s=`${year}-${String(month).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
   if(day(s).getUTCMonth()!==month-1)continue;
   if(available(s,events,blocked,summerStart,summerEnd))selected.push(s);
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
 const target=Number(cfg.ranking.round_count??34),cycle=Number(cfg.ranking.cycle_days??6),doubleEvery=Number(cfg.ranking.double_every??5);
 if(!Number.isInteger(target)||target<1||target>70||!Number.isInteger(cycle)||cycle<1||cycle>14||!Number.isInteger(doubleEvery)||doubleEvery<1||doubleEvery>70)return {events:[],issues:['Ongeldige Rankingkalenderinstellingen.']};
 const summerStart=cfg.calendar.summer_start,summerEnd=cfg.calendar.summer_end;
 const teamDate=addDays(summerStart,-1);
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
 const phaseConfig=[{month:3,n:4,type:'osc_qual'},{month:6,n:4,type:'osc_quarter'},{month:9,n:2,type:'osc_semi'}];
 for(const p of phaseConfig){
   const selected=assignDates(events,p.month,p.n);
   selected.forEach(e=>{e.type=p.type;});
   for(let i=selected.length;i<p.n;i++){
     const targetDay=Math.round((i+1)*28/(p.n+1));
     const preferred=`${year}-${String(p.month).padStart(2,'0')}-${String(targetDay).padStart(2,'0')}`;
     const date=pickExtra(year,p.month,preferred,events,blocked,summerStart,summerEnd);
     if(!date){issues.push('Onvoldoende ruimte voor '+eventLabel({type:p.type})+'.');break;}
     events.push({date,type:p.type,source:'extra'});
   }
 }
 const teamExisting=events.find(e=>e.date===teamDate);
 if(teamExisting){
   if(teamExisting.type!=='ranking')issues.push('Team Event overlapt een OSC-datum.');
   teamExisting.type='team_event';teamExisting.source='cycle';
 }else events.push({date:teamDate,type:'team_event',source:'extra',double_points:true});
 const q=Number(cfg.osc.qualifiers)||5;
 if(q<4||q>7)issues.push('Kies tussen vier en zeven OSC-kwalificaties.');
 for(let n=4;n<Math.max(4,Math.min(q,7));n++){
   const targets=[`${year}-03-24`,`${year}-04-06`,`${year}-04-12`];
   const preferred=targets[n-4];
   const month=n===4?3:4;
   const candidate=pickExtra(year,month,preferred,events,blocked,summerStart,summerEnd);
   if(!candidate){issues.push('Geen extra OSC-datum gevonden in '+(month===3?'maart':'april')+'.');continue;}
   events.push({date:candidate,type:'osc_qual',source:'extra'});
 }
 // Bij latere seizoenstart of een feestdag zijn mogelijk aanvullende Rankingdagen nodig.
 // Die worden expliciet als extra gemarkeerd; 34 blijft een harde grens.
 let rankingCount=events.filter(e=>rankingTypes.has(e.type)).length;
 const wants=target-rankingCount;
 if(wants>0){
   const candidateMonths=[4,10,2,5,7,9,11];
   for(let i=0;i<wants;i++){
     let candidates=[];
     for(const month of candidateMonths){
       for(let d=1;d<=31;d++){
         const date=`${year}-${String(month).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
         if(day(date).getUTCMonth()!==month-1||date<first||date>lastPreFinal)continue;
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
   if(wants>0)issues.push(wants+' extra Rankingdatum(s) nodig buiten de zesdaagse cyclus; controleer de verdeling.');
 }else if(wants<0){
   for(let i=0;i<-wants;i++){
     const candidates=events.filter(e=>e.type==='ranking').map(e=>({e,density:events.filter(x=>x.type==='ranking'&&x.date.slice(0,7)===e.date.slice(0,7)).length})).sort((a,b)=>b.density-a.density||b.e.date.localeCompare(a.e.date));
     if(!candidates.length)break;events.splice(events.indexOf(candidates[0].e),1);
   }
   issues.push((-wants)+' Rankingcyclusdagen weggelaten om het ingestelde aantal te bereiken.');
 }
 events.push({date:oscFinal,type:'osc_final',source:'final'});
 events.push({date:lastSaturdayNovember(year),type:'ranking_final',source:'final'});
 events.sort((a,b)=>a.date.localeCompare(b.date)||a.type.localeCompare(b.type));
 let number=0;
 for(const e of events)if(rankingTypes.has(e.type)){
   e.round=++number;
   e.double_points=e.type==='team_event'||number%doubleEvery===0;
 }
 const team=events.find(e=>e.type==='team_event');
 if(team){
   const nearest=events.filter(e=>e.type==='ranking'&&e.double_points)
     .sort((a,b)=>Math.abs(a.round-team.round)-Math.abs(b.round-team.round))[0];
   if(nearest)nearest.double_points=false;
 }
 return {events,issues};
}
export function validateSchedule(year,settings,events){
 const errors=[],notes=[],group={};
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
 }
 const target=Number(settings.ranking.round_count??34);
 const ranks=events.filter(e=>rankingTypes.has(e.type)),qual=events.filter(e=>e.type==='osc_qual');
 if(ranks.length!==target)errors.push('Er moeten precies '+target+' Rankingrondes zijn ('+ranks.length+' gevonden).');
 if((group.team_event||0)!==1)errors.push('Er moet precies één Team Event zijn.');
 if((group.osc_quarter||0)!==4||(group.osc_semi||0)!==2)errors.push('OSC vereist 4 kwartfinales en 2 halve finales.');
 if(qual.length!==Number(settings.osc.qualifiers))errors.push('Het aantal OSC-kwalificaties komt niet overeen met de instellingen.');
 if((group.osc_final||0)!==1||(group.ranking_final||0)!==1)errors.push('De beide finales moeten voorkomen.');
 const ids=ranks.map(e=>Number(e.round));
 if(new Set(ids).size!==target||ids.some(x=>x<1||x>target||!Number.isInteger(x)))errors.push('Rankingronde-nummers zijn niet uniek 1–'+target+'.');
 const team=ranks.find(e=>e.type==='team_event');
 if(team&&(day(team.date).getUTCDay()!==6||!team.double_points||team.date!==addDays(summerStart,-1)))errors.push('Team Event moet de eerste zaterdag van de zomerstop zijn, met dubbele punten.');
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
 notes.push('OSC-dagen zijn voorlopig gereserveerd; werkelijke beschikbaarheid bepaalt later de definitieve indeling.');
 return {errors:[...new Set(errors)],notes};
}
