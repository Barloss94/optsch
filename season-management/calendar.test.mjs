import test from 'node:test';
import assert from 'node:assert/strict';
import {generateSchedule,validateSchedule,defaultSettings,lastSaturdayNovember} from './calendar.mjs';

for (const qualifiers of [4,5,6,7]) {
  test('2027 gezamenlijke kalender, '+qualifiers+' OSC-kwalificaties',()=>{
    const settings=defaultSettings(2027);
    settings.osc.qualifiers=qualifiers;
    const {events,issues}=generateSchedule(2027,settings);
    const validation=validateSchedule(2027,settings,events);
    assert.deepEqual(validation.errors,[],validation.errors.join(' | '));
    assert.equal(events.filter(x=>['ranking','team_event'].includes(x.type)).length,34);
    assert.equal(events.filter(x=>x.type==='osc_qual').length,qualifiers);
    assert.equal(events.filter(x=>x.type==='osc_quarter').length,4);
    assert.equal(events.filter(x=>x.type==='osc_semi').length,2);
    assert.equal(events.filter(x=>x.type==='ranking_final')[0].date,'2027-11-27');
    assert.equal(events.filter(x=>x.type==='osc_final')[0].date,'2027-11-20');
    assert.equal(events.filter(x=>x.type==='team_event')[0].date,'2027-07-24');
    assert.equal(events.filter(x=>x.type==='team_event')[0].round,21);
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
test('2027 Team Event verplaatst reguliere double, niet het zesdaagse toernooi',()=>{
 const settings=defaultSettings(2027);
 const {events}=generateSchedule(2027,settings);
 const team=events.find(x=>x.type==='team_event');
 assert.equal(team.round,21);
 assert.ok(team.double_points);
 assert.equal(events.find(x=>x.type==='ranking'&&x.round===20)?.double_points,false);
 assert.equal(events.filter(x=>['ranking','team_event'].includes(x.type)&&x.double_points).length,6);
});
test('Nov einde is laatste zaterdag',()=>{
 assert.equal(lastSaturdayNovember(2027),'2027-11-27');
 assert.equal(lastSaturdayNovember(2028),'2028-11-25');
});
