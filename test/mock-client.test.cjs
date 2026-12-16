const assert=require('node:assert/strict');
const {test}=require('node:test');
global.localStorage={getItem:()=>null,setItem(){}};
require('./mock-client.js');
const {createClient,role,actor,reset,state}=global.OPTSCHMockClient;
test('isolated data, write restrictions, waiting-list offer and date consensus',async()=>{
 reset();
 const db=createClient();
 assert.equal((await db.auth.getSession()).data.session.user.email,'alex@example.invalid');
 assert.equal((await db.from('rounds').select('*')).data.length,34);
 assert.equal((await db.from('optsch_ranking_display_round_results').select('*').range(0,1)).data.length,2);
 for(const comp of ['osc','ohc']){
  const s=(await db.rpc('optsch_cup_registration_state',{p_comp:comp})).data;
  assert.equal(s.count,8);
  await db.rpc('optsch_cup_withdraw',{p_comp:comp,p_ref:s.roster[0].ref});
  const w=(await db.rpc('optsch_cup_registration_state',{p_comp:comp})).data.entries[0];
  assert.equal(w.status,'offered');assert.equal(Date.parse(w.deadline_at)%900000,0);
  await db.rpc('optsch_cup_respond',{p_id:w.id,p_accept:false});
  assert.equal(state().cup[comp].entries[1].status,'offered');
 }
 role('player');assert.ok((await db.from('rounds').insert({round_number:40})).error);
 for(let n=1;n<=7;n++){actor(n);await db.rpc('optsch_supercup_submit_dates',{p_dates:['2027-12-05'],p_start_time:'20:15'})}
 assert.equal(state().tables.supercup_editions[0].event_date,'2027-12-05');
 assert.equal(state().tables.supercup_editions[0].start_time,'20:15');
 assert.ok((await db.rpc('not_implemented')).error);
 reset();
});
