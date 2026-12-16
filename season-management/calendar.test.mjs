import test from 'node:test';
import assert from 'node:assert/strict';
import {generateSchedule,validateSchedule,defaultSettings,lastSaturdayNovember,draftSettings} from './calendar.mjs';

for (const qualifiers of [4,5,6,7]) {
  test('2027 gezamenlijke kalender, '+qualifiers+' OSC-kwalificaties',()=>{
    const settings=defaultSettings(2027);
    settings.osc.max_players=qualifiers*9;
    settings.osc.qualifiers=4; // stale manually entered counts must not control the calendar
    const {events,issues}=generateSchedule(2027,settings);
    const validation=validateSchedule(2027,settings,events);
    assert.deepEqual(validation.errors,[],validation.errors.join(' | '));
    assert.equal(events.filter(x=>['ranking','team_event'].includes(x.type)).length,34);
    assert.equal(events.filter(x=>x.type==='osc_qual').length,qualifiers);
    assert.equal(events.filter(x=>x.type==='osc_quarter').length,4);
    assert.equal(events.filter(x=>x.type==='osc_semi').length,2);
    assert.equal(events.filter(x=>x.type==='ranking_final')[0].date,'2027-11-27');
    assert.equal(events.filter(x=>x.type==='osc_final')[0].date,'2027-11-20');
    assert.equal(events.find(x=>x.special_slot==='before').date,'2027-07-20');
    assert.equal(events.find(x=>x.special_slot==='after').date,'2027-08-25');
    assert.ok(events.filter(x=>x.special_slot).every(x=>x.source==='cycle'));
    assert.ok(!events.some(x=>x.date==='2027-07-24'));
    assert.equal(events.find(x=>x.special_slot==='before').round,20);
    assert.equal(events.filter(x=>x.special_slot).length,2);
    assert.equal(events.filter(x=>x.type==='team_event').length,0);
    assert.equal(events.filter(x=>x.double_points).length,4);
    assert.ok(!events.some(x=>x.date==='2027-03-28'), 'no Easter');
    assert.ok(!events.some(x=>x.date==='2027-05-05'), 'no May 5');
    assert.equal(issues.filter(x=>x.includes('Onvoldoende')).length,0);
  });
}
test('Tweede toernooi op dezelfde datum wordt afgekeurd',()=>{
 const settings=defaultSettings(2027);
 const {events}=generateSchedule(2027,settings);
 events[1].date=events[0].date;
 assert.ok(validateSchedule(2027,settings,events).errors.some(x=>x.includes('Dubbele speeldatum')));
});
test('Periodeafsluitingen dubbel, zomerrondes afzonderlijk',()=>{
 const settings=defaultSettings(2027);
 const {events}=generateSchedule(2027,settings);
 const summer=events.filter(x=>x.special_slot);
 assert.equal(summer.length,2);
 assert.ok(summer.every(x=>!x.double_points&&x.type==='ranking'));
 assert.ok(settings.ranking.periods.every(p=>p.rounds.length===8&&p.rounds.every(r=>!summer.some(x=>x.round===r))));
 assert.deepEqual(events.filter(x=>x.double_points).map(x=>x.round),settings.ranking.periods.map(p=>Math.max(...p.rounds)));
 assert.equal(events.find(x=>x.period_end===1).double_points,true);
 events.find(x=>x.period_end===1).double_points=false;
 assert.ok(validateSchedule(2027,settings,events).errors.length>0);
});
test('Optioneel Team Event verandert geen periodeafsluiting',()=>{
 const settings=defaultSettings(2027);
 settings.ranking.summer_after_format='team_event';
 settings.ranking.summer_after_name='Team Event';
 settings.ranking.summer_after_double=true;
 const {events}=generateSchedule(2027,settings);
 assert.equal(events.find(x=>x.special_slot==='after').type,'team_event');
 assert.equal(events.find(x=>x.special_slot==='after').double_points,false);
 assert.equal(events.filter(x=>x.period_end&&x.double_points).length,4);
 assert.equal(events.filter(x=>x.double_points).length,4);
 assert.deepEqual(validateSchedule(2027,settings,events).errors,[]);
});
test('Nov einde is laatste zaterdag',()=>{
 assert.equal(lastSaturdayNovember(2027),'2027-11-27');
 assert.equal(lastSaturdayNovember(2028),'2028-11-25');
});

test('Oude extra zaterdag vóór de zomerstop wordt afgekeurd',()=>{
 const settings=defaultSettings(2027);
 const {events}=generateSchedule(2027,settings);
 events.find(e=>e.special_slot==='before').date='2027-07-24';
 assert.ok(validateSchedule(2027,settings,events).errors.some(e=>e.includes('cyclusdag 2027-07-20')));
});

test('Goedgekeurd 2027-reglement: 24 resultaten en zeven Supercup-bronnen',()=>{const cfg=defaultSettings(2027);assert.equal(cfg.ranking.best_results_count,24);assert.equal(cfg.ranking.period_bonus_stack,2000);assert.equal(cfg.supercup.qualification_sources.length,7);assert.equal(cfg.ranking.direct_period_finalists,true);});

test('63-player maximum reserves seven qualification dates regardless of old setting',()=>{const settings=defaultSettings(2027);settings.osc.qualifiers=5;const {events}=generateSchedule(2027,settings);const q=events.filter(e=>e.type==='osc_qual');assert.equal(q.length,7);assert.equal(q.filter(e=>e.source==='extra').length,3);assert.equal(q.filter(e=>e.source!=='extra').length,4);assert.deepEqual(validateSchedule(2027,settings,events).errors,[]);});


test('competition date windows constrain automatic and manual planning',()=>{
 const cfg=draftSettings(2027);
 cfg.ranking.play_start_date='2027-02-20';cfg.ranking.play_end_date='2027-11-27';
 cfg.osc.play_start_date='2027-03-15';cfg.osc.play_end_date='2027-11-20';
 cfg.supercup.play_start_date='2027-12-01';cfg.supercup.play_end_date='2027-12-09';
 const result=generateSchedule(2027,cfg);
 for(const e of result.events){const w=e.type.startsWith('osc_')?cfg.osc:cfg.ranking;assert.ok(e.date>=w.play_start_date&&e.date<=w.play_end_date);}
 const manuallyMoved=result.events.map(e=>e.type==='ranking'&&e.round===1?{...e,date:'2027-02-01'}:e);
 assert.ok(validateSchedule(2027,cfg,manuallyMoved).errors.some(e=>e.includes('buiten de ingestelde speelperiode')));
 cfg.ranking.play_end_date='2027-11-01';const narrow=generateSchedule(2027,cfg);
 assert.ok(!narrow.events.some(e=>e.type==='ranking_final'));assert.ok(narrow.issues.some(e=>e.includes('Rankingfinale')));
 cfg.osc.play_start_date='2027-12-01';assert.equal(generateSchedule(2027,cfg).events.length,0);
});
