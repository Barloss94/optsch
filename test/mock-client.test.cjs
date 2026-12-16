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
test('ranking finale, results, participation and permissions',async()=>{
 reset();const db=createClient(),run=async(n,a)=>{const r=await db.rpc(n,a);assert.equal(r.error,null,n+': '+r.error?.message);return r.data};
 assert.equal((await run('generate_finale_access_codes',{p_season_id:3})).length,32);
 assert.equal((await run('get_finale_access_status',{p_code:'0000000001'})).registration_status,'pending');
 await run('set_finale_response_by_code',{p_code:'0000000001',p_status:'confirmed'});
 assert.equal((await run('get_finale_access_status',{p_code:'0000000001'})).registration_status,'confirmed');
 await run('set_finale_response_admin',{p_season_id:3,p_player_id:2,p_status:'declined'});
 assert.equal(state().tables.finale_registrations[27].qualification_type,'finalist');
 await run('set_finale_response_deadline',{p_season_id:3,p_deadline_at:new Date(Date.now()+86400000).toISOString()});
 await run('optsch_set_ranking_final_payout',{p_season_id:3,p_percentages:[20,15,15,10,10,10,10,5,5]});
 role('player');assert.equal(await run('optsch_can_submit_ranking_results'),false);
 await run('optsch_register_ranking_round',{p_round_id:6});
 assert.ok((await db.rpc('optsch_register_ranking_round',{p_round_id:6})).error);
 assert.ok((await db.rpc('optsch_submit_ranking_results',{p_round_id:6,p_ordered_player_ids:[1,2]})).error);
 role('ranking_results');assert.equal((await run('optsch_submit_ranking_results',{p_round_id:6,p_ordered_player_ids:[1,2]})).players,2);
 assert.equal((await run('get_my_financial_stats')).total_buy_in,45);
});
test('local administration, push delivery, evaluation and OHC lifecycle',async()=>{
 reset();const db=createClient(),run=async(n,a)=>{const r=await db.rpc(n,a);assert.equal(r.error,null,n+': '+r.error?.message);return r.data};
 await run('optsch_decide_alias_review',{p_review_id:'alias-1',p_target_id:1});await run('optsch_link_registered_player',{p_user_id:'guest-demo',p_player_id:5,p_approve:true});
 await run('optsch_verify_external_identity',{p_source:'ohc',p_source_ref:'example-ohc',p_canonical_player_id:2});
 await run('optsch_decide_profile_link',{p_request_id:'link-1',p_source_player_id:5,p_approve:true});
 assert.equal((await run('optsch_unlinked_registered_accounts')).length,0);
 await run('optsch_admin_account_removals');await run('optsch_notification_reminder',{p_code:'ranking_round',p_hours:36,p_enabled:true});
 await run('optsch_notification_subscribe',{p_subscription:{endpoint:'https://optsch-test.invalid/demo'}});
 assert.equal(await run('optsch_notification_device_status',{p_endpoint:'https://optsch-test.invalid/demo'}),true);
 await run('optsch_push_worker_keys');const jobs=await run('optsch_push_worker_claim');assert.ok(jobs.length);
 for(const j of jobs)await run('optsch_push_worker_finish',{p_event_key:j.event_key,p_subscription_id:j.subscription_id,p_lease:j.lease,p_outcome:'simulated'});
 assert.equal((await run('optsch_push_worker_claim')).length,0);
 await run('optsch_notification_unsubscribe',{p_endpoint:'https://optsch-test.invalid/demo'});
 await run('ranking_evaluation_submit',{p_answers:{demo:'yes'},p_test:true});
 assert.equal((await run('ranking_evaluation_population',{p_year:2027})).responses,1);
 await run('ranking_evaluation_transition',{p_phase:'closed'});assert.ok((await db.rpc('ranking_evaluation_submit',{p_answers:{demo:'yes'}})).error);
 await run('ohc_archive_and_start_new',{p_event_id:'demo-ohc',p_expected_version:1,p_archive_title:'Test 2027'});
 assert.equal((await db.from('ohc_archive_public').select('*')).data.length,1);
 assert.equal(state().tables.ohc_events[0].state.players.length,0);
 assert.ok((await db.rpc('ohc_reset_current',{p_event_id:'demo-ohc',p_expected_version:1})).error);
 await run('ohc_reset_current',{p_event_id:'demo-ohc',p_expected_version:2});
});
test('C-game financial demo operations and extra Supercup results',async()=>{
 reset();const db=createClient(),run=async(n,a)=>{const r=await db.rpc(n,a);assert.equal(r.error,null,n+': '+r.error?.message);return r.data};
 await run('save_cashgame_rakeback',{p_id:'action',p_name:'Demo',p_start:'2026-01-01',p_end:'2027-01-01',p_percentage:10,p_sessions:['cg-demo-1'],p_points_hands:true});
 await run('save_cashgame_player_links',{p_group:'group',p_name:'Test',p_ids:['DEMO01','DEMO02']});
 await run('bind_cashgame_login_by_id',{p_id:'DEMO02',p_user_id:'guest-demo'});
 const month=state().tables.cashgame_sessions[0].session_date.slice(0,7)+'-01';
 await run('prepare_cashgame_month',{p_month:month});await run('approve_cashgame_month',{p_month:month});
 assert.equal(state().tables.cashgame_month_approvals.length,1);
 await run('prepare_cashgame_month',{p_month:month});assert.equal(state().tables.cashgame_month_approvals.length,0);
 await run('record_cashgame_jackpot',{p_id:'payout',p_rule:'demo-rule',p_session:'cg-demo-1',p_winner:'DEMO02',p_expected_amount:100,p_expected_balance:5000});
 await run('cancel_cashgame_jackpot',{p_id:'payout',p_reason:'Test'});assert.equal(state().tables.cashgame_jackpot_payouts[0].status,'cancelled');
 const ed=state().tables.supercup_editions[0];
 await db.from('supercup_editions').update({qualification_sources:[...ed.qualification_sources,{key:'extra_demo',label:'Demo',slots:1}]}).eq('id',3);
 await run('optsch_supercup_save_extra_results',{p_edition_id:3,p_key:'extra_demo',p_players:[1,8,9]});
 assert.equal((await run('optsch_supercup_extra_results',{p_edition_id:3})).results.length,3);
 assert.equal(state().tables.supercup_qualifiers.find(q=>q.qualification==='extra_demo').player_id,8);
});


test('demo rejects calendar dates outside the configured competition window',async()=>{
 reset();const db=createClient();const settings={ranking:{play_start_date:'2027-02-01',play_end_date:'2027-11-27'},osc:{play_start_date:'2027-03-01',play_end_date:'2027-11-20'},supercup:{play_start_date:'2027-12-03',play_end_date:'2027-12-07'}};
 assert.ok((await db.rpc('optsch_save_joint_plan_checked',{p_year:2027,p_settings:settings,p_calendar:[{type:'ranking',date:'2027-01-30'}]})).error);
 assert.equal((await db.rpc('optsch_save_joint_plan_checked',{p_year:2027,p_settings:settings,p_calendar:[]})).error,null);
 assert.ok((await db.rpc('optsch_supercup_reschedule',{p_date:'2027-12-09'})).error);
 assert.equal((await db.rpc('optsch_supercup_reschedule',{p_date:'2027-12-06'})).error,null);
});

test('native verification, password changes and recovery are isolated in the local demo',async()=>{
 reset();const db=createClient();await db.auth.signOut();
 const email='test@example.invalid',password='Ab1!cd';
 const signup=await db.auth.signUp({email,password,options:{data:{display_name:'Test Speler'}}});
 assert.equal(signup.error,null);assert.equal(signup.data.session,null);
 assert.ok((await db.auth.signInWithPassword({email,password})).error);
 assert.equal(global.OPTSCHMockClient.confirmDemoMail(),'signup');
 assert.equal((await db.auth.signInWithPassword({email,password})).error,null);
 assert.ok((await db.auth.updateUser({password:'Cd2!ef'})).error);
 assert.equal((await db.auth.updateUser({password:'Cd2!ef',current_password:password})).error,null);
 const temp=createClient('','',{auth:{persistSession:false}});
 assert.ok((await temp.auth.updateUser({email:'new@example.invalid'})).error);
 assert.equal((await temp.auth.signInWithPassword({email,password:'Cd2!ef'})).error,null);
 assert.equal((await temp.auth.updateUser({email:'new@example.invalid'})).error,null);
 await temp.auth.signOut({scope:'local'});
 assert.equal((await db.auth.getUser()).data.user.email,email);
 assert.equal(global.OPTSCHMockClient.confirmDemoMail(),'email_change');
 assert.equal((await db.auth.signInWithPassword({email:'new@example.invalid',password:'Cd2!ef'})).error,null);
 await db.auth.resetPasswordForEmail('new@example.invalid');
 assert.equal(global.OPTSCHMockClient.confirmDemoMail(),'recovery');
 assert.equal((await db.auth.updateUser({password:'Ef3!gh'})).error,null);
 reset();
});

test('registration refusal removes the profile and requires player resubmission',async()=>{
 reset();const db=createClient();const guest={p_guest_id:'guest-demo',p_reason:'Volledige achternaam ontbreekt.'};
 role('player');assert.ok((await db.rpc('optsch_reject_guest',guest)).error);
 role('admin');assert.equal((await db.rpc('optsch_pending_verified_guests')).data.length,1);
 assert.ok((await db.rpc('optsch_reject_guest',{p_guest_id:'guest-demo',p_reason:' '})).error);
 assert.equal((await db.rpc('optsch_reject_guest',guest)).error,null);
 assert.equal((await db.rpc('optsch_pending_verified_guests')).data.length,0);
 assert.equal((await db.rpc('optsch_rejected_guests')).data[0].id,'guest-demo');
 assert.equal((await db.rpc('optsch_rejected_guests')).data[0].reason,'Volledige achternaam ontbreekt.');
 assert.equal((await db.rpc('optsch_unlinked_registered_accounts')).data.length,0);
 assert.ok((await db.rpc('optsch_approve_guest',guest)).error);
 assert.ok((await db.rpc('optsch_link_registered_player',{p_user_id:'guest-demo',p_player_id:5,p_approve:true})).error);
 assert.equal((await db.from('profiles').select('*').eq('id','guest-demo').maybeSingle()).data,null);
 role('rejected');assert.equal((await db.rpc('optsch_my_registration_status')).data,'rejected');
 assert.equal((await db.from('profiles').select('*').eq('id','00000000-0000-4000-8000-000000000001').maybeSingle()).data,null);
 assert.equal((await db.rpc('optsch_resubmit_registration',{p_first_name:'Nieuwe',p_last_name:'Speler',p_terms_version:'1.0',p_privacy_version:'1.0'})).error,null);
 assert.equal((await db.rpc('optsch_my_registration_status')).data,'pending');
 assert.equal((await db.from('profiles').select('*').eq('id','00000000-0000-4000-8000-000000000001').maybeSingle()).data.display_name,'Nieuwe Speler');
 reset();
});

test('submitted Pokerrrr2 ID suggests a profile after email confirmation and requires approval',async()=>{
 reset();const db=createClient();await db.auth.signOut();
 const email='ranking@example.invalid';
 assert.equal((await db.auth.signUp({email,password:'Ab1!cd',options:{data:{display_name:'Test Speler',optsch_pokerrrr2_id:'#ABC12'}}})).error,null);
 role('admin');
 assert.equal((await db.rpc('optsch_unlinked_registered_accounts')).data[0].pokerrrr2_id,null);
 assert.equal((await db.rpc('optsch_unlinked_registered_accounts')).data[0].suggested_player,null);
 global.OPTSCHMockClient.confirmDemoMail();
 role('player');assert.ok((await db.rpc('optsch_unlinked_registered_accounts')).error);
 role('admin');
 const [request]=(await db.rpc('optsch_unlinked_registered_accounts')).data;
 assert.equal(request.email,email);
 assert.equal(request.pokerrrr2_id,'#ABC12');
 assert.equal(request.pokerrrr2_match,'matched');
 assert.equal(request.suggested_player.id,5);
 assert.equal(state().guestLinked,undefined);
 assert.equal((await db.rpc('optsch_link_registered_player',{p_user_id:request.id,p_player_id:request.suggested_player.id,p_approve:true})).error,null);
 assert.deepEqual((await db.rpc('optsch_unlinked_registered_accounts')).data,[]);
 reset();
});
