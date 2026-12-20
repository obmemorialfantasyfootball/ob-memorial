from playwright.sync_api import sync_playwright
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
import json,threading,tempfile,subprocess,os
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),Quiet)
threading.Thread(target=server.serve_forever,daemon=True).start()
with tempfile.TemporaryDirectory() as tmp:
 path=tmp+'/sample.json'
 subprocess.run(['node','tests/edge.mjs'],check=True,env=dict(os.environ,SAMPLE=path))
 v=json.load(open(path))
v['requirements']['roster'][0]['name']='Test player'
draft_data=json.load(open(os.environ['DRAFT_DATA'])) if os.getenv('DRAFT_DATA') else None
s,g=v['season'],v['requirements']['game_id']
with sync_playwright() as tool:
 b=tool.chromium.launch(executable_path=os.environ.get('CHROMIUM'),args=['--no-sandbox'])
 for width in [390,1366]:
  p=b.new_page(viewport={'width':width,'height':850})
  p.set_default_timeout(15000 if os.getenv('LIVE_ESPN') else 3500)
  failures=[];calls=[];directory={}
  p.clock.set_fixed_time('2026-12-19T12:00:00Z')
  p.on('pageerror',lambda e:failures.append(str(e)))
  challenge={}
  def mock(route):
   req=route.request
   key=req.url.split('?')[0].split('/')[-1]
   calls.append(key)
   if key=='recover':
    challenge.update(req.post_data_json)
    assert challenge['code_challenge_method']=='s256'
   if 'grant_type=pkce' in req.url:
    import hashlib,base64
    assert base64.urlsafe_b64encode(hashlib.sha256(req.post_data_json['code_verifier'].encode()).digest()).decode().rstrip('=')==challenge['code_challenge']
   if key=='user':
    assert req.method=='PUT' and req.headers.get('authorization')=='Bearer synthetic'

   data={'token':dict(access_token='synthetic',expires_in=3600),'get_admin_access':dict(authorized=True,role='owner'),
    'weeks':[dict(id=g,name='Fixture',slate_date='2026-12-20',status='draft',contests=dict(season_id=s))],
    'admin_build_weekly_groups':dict(groups_created=14),
    'seasons':[dict(id=s,year=2026,name='Test season',status='draft')],
    'nfl_games':[dict(id=g,season_id=s,home_team_id='h',away_team_id='a',kickoff_at='2026-01-11T18:00:00Z')],
    'admin_consume_nfl_retrieval_limit':True,
    'nfl_teams':[dict(id=s,abbreviation='IND'),dict(id='h',abbreviation='KC'),dict(id='a',abbreviation='BUF')],
    'postseason-nfl-retrieval':v}.get(key,[])
   if (os.getenv('GAME_FILES') or os.getenv('SCORE_CACHE')) and 'nfl_games' in calls:
    from uuid import UUID
    phi=str(UUID(int=31337))
    if key=='nfl_games' and 'or=' not in req.url and ('nfl_game_rosters' not in calls or 'external_game_id' in req.url):
     data=[dict(id=g,season_id=s,home_team_id=phi,away_team_id=s,kickoff_at='2026-12-13T18:00:00+00:00',external_game_id='401873114',external_source='espn')]
    if key=='admin_nfl_preview' and os.getenv('SCORE_CACHE') and req.post_data_json['p_key'].startswith('scoring:'):
     with open(os.environ['SCORE_CACHE']) as f:data=json.load(f)
     data['target']['game']=g
    if key=='nfl_teams':data.append(dict(id=phi,abbreviation='PHI',name='Philadelphia'))
    if key=='weeks' and 'contests!inner' in req.url:data=[dict(id=g,name='Closed fixture',slate_date='2026-12-13',contests=dict(season_id=s,kind='regular'))]
    if key=='nfl_game_rosters':
     data=[dict(team_id=s,player_id=str(UUID(int=int(x))),nfl_players=dict(name='Player '+x,external_source='espn',external_player_id=x)) for x in ['4429084','4050373','4429684','4242335','4571557']]
     if os.getenv('SCORE_CACHE') and calls.count('nfl_game_rosters')==1:data=data[1:]
    if key=='admin_import_reviewed_game_scoring':
     a=req.post_data_json
     assert a['p_game']==g and a['p_week']==g and a['p_home']==0 and a['p_away']==27 and a['p_reason']=='Reviewed fixture' and len(a['p_credits'])==12
     data=dict(processed=12,credits=[dict(c,event_id=str(UUID(int=i+1))) for i,c in enumerate(a['p_credits'])])
   if key in ('summary','plays') and os.getenv('GAME_FILES'):
    assert not any(k in req.headers for k in ('authorization','apikey','referer'))
    with open(os.path.join(os.environ['GAME_FILES'],'phi' if key=='summary' else 'plays')) as f:data=json.load(f)
   if key=='weeks' and 'WEEK_TEST' in calls:
    data=[dict(id=g,name='Test week',status='closed' if 'admin_finalize_reviewed_week' not in calls else 'published' if calls.count('admin_confirm_week_release')==2 else 'scored',slate_date='2026-12-13',contest_id=s)]
   if key in ('admin_week_projection','admin_week_release_preview'):
    ok=calls.count('admin_week_projection')>1
    data=dict(status='scored' if 'admin_finalize_reviewed_week' in calls else 'closed',
     readiness=dict(all_games_verified=ok,games=[dict(game_id=g,verified=True),dict(game_id=s,verified=ok)]))
    if ok:
     data['weekly']=[dict(entry_id=str(i),participant_name='Fixture '+str(i),provisional_rank=i+1,total_points=v,bonus_points=5 if i==0 else 0,pick_points=v-(5 if i==0 else 0)) for i,v in enumerate([25,20,16])]
     data['season']=[dict(participant_name=n,provisional_rank=k,tied=k==1,weeks_played=w,published_points=b,week_points=v,total_points=b+(v or 0)) for n,k,w,b,v in [('Absent',1,1,25,None),('Fixture 0',1,1,0,25),('Fixture 1',3,1,0,20),('Fixture 2',4,1,0,16)]]
    if key=='admin_week_release_preview':
     data['weekly'][0]['tied']=True
     data['weekly'][1].update(tied=True,provisional_rank=1,pick_points=25,total_points=25)
     data=dict(year=2026,number=15,week=g,stage='publish' if 'admin_confirm_week_release' in calls else 'approve',projection=data,
      board=[dict(week_number=n,alias=a,weeks=1,place=i+1,picks=v,bonus=0,points=v) for n in (None,15) for i,(a,v) in enumerate([('North',20),('South',16)])])
   if key=='admin_confirm_week_release':
    payload=req.post_data_json
    assert payload['p_stage']==payload['p_review']['stage']==('approve' if calls.count(key)==1 else 'publish')
    assert payload['p_reason']=='Fixture reviewed' and payload['p_week']==g
   if key=='seasons' and 'QUAL_TEST' in calls:data=[dict(id=s,year=2026,name='Fixture',status='active')]
   if key=='scoring_rule_sets' and 'contests!inner' in req.url:
    assert 'contests.season_id=eq.'+s in req.url
    data=[dict(id=g,name='Official',version=2,contests=dict(name='Regular',season_id=s)),dict(id=s,name='Other',version=1,contests=dict(name='Old',season_id=g))]
   if key in ('admin_preview_postseason_qualification','admin_get_locked_postseason_qualification','admin_lock_postseason_qualification'):
    candidates=[dict(participant_name='Qualifier '+str(i),participant_id=str(i),provisional_rank=min(i,10),weeks_played=12,pick_points=150-min(i,10),bonus_points=5,total_points=155-min(i,10)) for i in range(1,12)]
    tie=calls.count('admin_preview_postseason_qualification')==1
    data=dict(status='cutoff_tie' if tie else 'preview_ready',candidates=candidates if tie else candidates[:10],candidate_count=11 if tie else 10,cutoff_tie=tie,unpublished_weeks=0)
    if key=='admin_get_locked_postseason_qualification':data=dict(candidates=candidates[:10]) if 'admin_lock_postseason_qualification' in calls else None
    if key=='admin_lock_postseason_qualification':assert req.post_data_json==dict(p_season=s,p_expected=data,p_reason='Practice review')
    if data is None:
     route.fulfill(body='null',content_type='application/json',headers={'access-control-allow-origin':'*'});return
   if draft_data:
    if key=='admin_postseason_submission_status':data=draft_data['entrants']
    if key=='admin_list_postseason_candidates':data=draft_data['pool']
    if key=='admin_simulate_postseason_draft':data=draft_data['draft']
    if key=='admin_approve_postseason_draft':assert req.post_data_json['p_expected']==draft_data['draft']
    if key=='admin_approve_postseason_draft_order':
     assert req.post_data_json['p_order']==[r['participant_id'] for r in draft_data['entrants']]
   if key=='admin_draft_communications':
    data=dict(window='Open',as_of='2026-12-19T12:00Z',opens_at='2026-12-18T12:00Z',deadline_at='2026-12-21T12:00Z',
      people=[dict(participant_name='Tester '+str(i),receipt_status='uncertain' if i==0 else 'accepted',submitted=i<8,submitted_at='2026-12-19T10:00Z' if i<8 else None,status='accepted' if i<8 else 'uncertain' if i==8 else 'not_queued',expires_at='2026-12-21T13:00Z' if i!=9 else None) for i in range(10)])
   if key=='admin_communications_summary':
    data=dict(status_counts=dict(pending=2,sent=8,failed=1),interrupted=0,terminal_failures=1)
   if key=='admin_list_confirmation_emails':
    assert req.post_data_json['p_status']=='failed'
    data=dict(total=1,emails=[dict(participant_name='Practice failure',email='private@example.invalid',status='failed',attempt_count=2,terminal_failure=True)])
   if key=='admin_finalize_reviewed_week':
    assert req.post_data_json['p_review']['weekly'][0]['total_points']==25
   if key=='nfl_games' and 'id=in.' in req.url:
    data=[dict(id=i,away_team_id='a',home_team_id='h',status='final',away_score=3,home_score=7) for i in (s,g)]
   if key=='admin_preview_entry_scores':
    data=[dict(entry_id=str(i),total_points=v,bonus_points=5 if i==0 else 0,pick_points=v-(5 if i==0 else 0)) for i,v in enumerate([25,20,16])]
   if key=='admin_list_entries':
    data=dict(total=3,entries=[dict(id=str(i),participant_name='Fixture '+str(i)) for i in range(3)])
   if key=='admin_preview_week_rankings':
    data=[dict(participant_name='Fixture '+str(i),provisional_rank=i+1,total_points=v,tied=False) for i,v in enumerate([25,20,16])]
   if key=='roster':
    assert 'authorization' not in req.headers and 'apikey' not in req.headers
    assert req.url.endswith('/teams/11/roster')
    if os.getenv('ROSTER_FILE'):
     with open(os.environ['ROSTER_FILE']) as fh:data=json.load(fh)
    else:
     player=dict(id='123',fullName='Test Player',position=dict(abbreviation='QB'),status=dict(type='active'))
     data=dict(team=dict(id='11',abbreviation='IND'),season=dict(year=2026),athletes=[dict(position='offense',items=[player]),dict(position='practiceSquad',items=[player])])
   if key=='nfl_games' and 'or=' in req.url:
    data=[dict(id=g,home_team_id=s,away_team_id='a',status='scheduled',kickoff_at='2026-12-27T18:00:00Z')]
   if key=='admin_lookup_player_ids':
    data=[directory.get(x,dict(external_id=x,player_id=None)) for x in req.post_data_json['p_ids']]
   if key=='admin_import_roster_batch':
    assert req.post_data_json==dict(p_game=g,p_roster=[dict(player_id=s,team_id=s)])
    data=dict(inserted=1,unchanged=0,conflicts=0,players=[dict(player_id=s,team_id=s,status='inserted')])
   if key=='admin_import_player_batch':
    rows=req.post_data_json['p_players']
    assert len(rows)==1
    x=rows[0]['external_id']
    new=x not in directory
    directory[x]=dict(rows[0],player_id=s)
    data=dict(inserted=int(new),unchanged=int(not new),conflicts=0,players=[dict(player_id=s,external_id=x,status='inserted' if new else 'unchanged')])
   if key=='scoreboard':
    assert 'authorization' not in req.headers and 'apikey' not in req.headers and 'referer' not in req.headers
    assert req.url.endswith('scoreboard?dates=20250105')
    if os.getenv('LIVE_ESPN'):
     import subprocess
     data_bytes=subprocess.check_output(['curl','--max-time','12','-fsS','-H','Origin: https://obmemorialfantasyfootball.github.io',req.url])
     route.fulfill(body=data_bytes,content_type='application/json',headers={'access-control-allow-origin':'*'});return
    route.fulfill(json={'events':[dict(id=str(i+1),date='2025-01-05T18:00Z',competitions=[dict(competitors=[dict(homeAway='home',team=dict(abbreviation='GB')),dict(homeAway='away',team=dict(abbreviation='BUF'))])]) for i in range(14)]},headers={'access-control-allow-origin':'*'});return
   if key=='ob-nfl-schedule':
    if req.post_data_json['date']=='2025-01-05':
     route.fulfill(status=502,json=dict(browser_lookup=True,date='2025-01-05'),headers={'access-control-allow-origin':'*'});return
    selected=req.post_data_json['date']
    data=dict(date=selected,games=[dict(external_game_id='42',home='GB',away='BUF',kickoff_at=selected+'T19:00:00Z')],requires_review=True)
   if key=='admin_import_schedule_batch':
    assert req.post_data_json['p_season']==s
    data=dict(inserted=1,unchanged=0,conflicts=0,games=[dict(external_id='42',game_id=g,status='inserted')])
   if key=='postseason-nfl-retrieval':
    assert req.post_data_json==dict(season=s,game=g)
    assert req.headers.get('authorization')=='Bearer synthetic'
   route.fulfill(json=data,headers={'access-control-allow-origin':'*','content-range':'0-0/0'})
  p.route('https://**/*',mock)
  try:
   p.goto('http://127.0.0.1:%d/'%server.server_port+os.environ.get('PORTAL_PATH','ob-admin/'))
   home=p.url
   p.fill('input[type=email]','tester@example.invalid')
   p.click('#recover')
   p.get_by_text('Check your email.',exact=False).wait_for()
   p.goto(home+'?code=test-only')
   p.fill('[name=first]','Sample-test-only');p.fill('[name=repeat]','Mismatch-test-only')
   p.click('#newPassword button')
   assert 'user' not in calls and p.url==home
   p.fill('[name=repeat]','Sample-test-only');p.click('#newPassword button')
   p.get_by_text('Password set.',exact=False).wait_for()
   assert calls.count('user')==1
   p.goto(home+'?code=test-only')
   p.get_by_text('This link could not be used.',exact=False).wait_for()
   assert calls.count('token')==1
   p.fill('input[type=email]','tester@example.invalid');p.fill('#signin input[type=password]','fixture')
   p.click('#signin button')
   p.get_by_text('Find players',exact=True).click()
   boxes=p.locator('.lookup input[type=checkbox]')
   boxes.first.wait_for()
   print('IND',boxes.count())
   assert boxes.count()==(16 if os.getenv('ROSTER_FILE') else 1)
   assert 'admin_import_player_batch' not in calls
   boxes.first.check()
   p.once('dialog',lambda d:d.dismiss())
   p.locator('.lookup button:text-is("Import selected players (1)")').click()
   assert 'admin_import_player_batch' not in calls
   p.once('dialog',lambda d:d.accept())
   p.locator('.lookup button:text-is("Import selected players (1)")').click()
   p.get_by_text('1 new · 0 unchanged · 0 conflicts.',exact=True).wait_for()
   assert 'admin_import_roster_batch' not in calls
   p.get_by_text('Find players',exact=True).click()
   p.get_by_text('Select saved (1)',exact=True).click()
   assert p.locator('.lookup input:checked').count()==1
   p.locator('.lookup select').last.select_option(g)
   p.once('dialog',lambda d:d.accept())
   p.get_by_text('Import selected players (1)',exact=True).click()
   p.get_by_text('Game roster updated. 1 added',exact=False).wait_for()
   assert calls.count('admin_import_roster_batch')==1
   p.fill('.schedule-panel input','2025-01-05')
   p.click('.schedule-panel button')
   p.get_by_text('Preview only.',exact=False).wait_for()
   assert '14 games found' in p.inner_text('.schedule-panel') and calls.count('scoreboard')==1
   assert 'admin_import_schedule_batch' not in calls
   p.fill('.schedule-panel input','2026-12-20')
   p.click('.schedule-panel button')
   p.select_option('.schedule-panel:not(.lookup):not(.matchup) select',s)
   p.once('dialog',lambda d:d.dismiss())
   p.get_by_text('Import reviewed schedule',exact=True).click()
   assert 'admin_import_schedule_batch' not in calls
   p.once('dialog',lambda d:d.accept())
   p.get_by_text('Import reviewed schedule',exact=True).click()
   p.get_by_text('1 added',exact=False).wait_for()
   if (os.getenv('GAME_FILES') or os.getenv('SCORE_CACHE')):
    p.click('nav button:text-is("NFL games")')
    auto=p.locator('.auto-scoring')
    auto.locator('button').first.click()
    auto.get_by_text('Read-only replay. No scores saved.',exact=True).wait_for()
    assert '72 OB points' in auto.inner_text() and auto.locator('td').count()==48
    assert 'admin_import_reviewed_game_scoring' not in calls
    auto.locator('select').first.select_option(g)
    auto.get_by_text('Retrieve scoring',exact=True).click()
    save=auto.get_by_text('Save reviewed scoring',exact=True)
    if os.getenv('SCORE_CACHE'):
     auto.get_by_text('Saving blocked.',exact=False).wait_for()
     assert not save.count() and 'Richardson' in auto.inner_text()
     auto.get_by_text('Retrieve scoring',exact=True).click()
    save.wait_for()
    if os.getenv('SCORE_CACHE'):
     assert 'Server preview retrieved' in auto.inner_text() and 'summary' not in calls and 'plays' not in calls
    assert save.is_disabled()
    auto.locator('input').fill('Reviewed fixture')
    p.once('dialog',lambda d:d.dismiss())
    save.click()
    assert 'admin_import_reviewed_game_scoring' not in calls
    p.once('dialog',lambda d:d.accept())
    save.click()
    auto.get_by_text('Scoring saved.',exact=False).wait_for()
    assert calls.count('admin_import_reviewed_game_scoring')==1 and save.is_disabled()
    print(width,'automatic replay and reviewed save passed')
   calls.append('WEEK_TEST')
   p.click('nav button:text-is("Weekly contests")')
   weekly=p.locator('.weekly-review')
   weekly.get_by_text('1 of 2 games verified',exact=True).wait_for()
   assert 'admin_preview_entry_scores' not in calls
   weekly.get_by_text('Review week',exact=True).click()
   finish=weekly.get_by_text('Calculate official scores',exact=True)
   finish.wait_for()
   assert weekly.locator('table').nth(1).locator('tr').nth(1).locator('td').all_inner_texts()==['1','Fixture 0','20','5','25']
   assert weekly.locator('table').last.locator('tr').nth(1).locator('td').all_inner_texts()==['1 (tie)','Absent','1','25','—','25']
   p.once('dialog',lambda d:d.dismiss())
   finish.click()
   assert 'admin_finalize_reviewed_week' not in calls
   p.once('dialog',lambda d:d.accept())
   with p.expect_response('**/rpc/admin_finalize_reviewed_week'):finish.click()
   weekly.locator('select option').filter(has_text='scored').wait_for(state='attached')
   weekly.get_by_text('Provisional standings',exact=False).wait_for()
   assert 'admin_publish_week_results' not in calls
   weekly.get_by_text('Shared first place · Fixture 0, Fixture 1',exact=True).wait_for()
   public=weekly.locator('.release-preview')
   assert '2 of 3 entries visible' in public.inner_text() and 'North' in public.inner_text() and 'Fixture' not in public.inner_text()
   for i,title in enumerate(['Approve finishing positions','Publish reviewed results']):
    go=public.get_by_text(title,exact=True)
    go.wait_for()
    assert go.is_disabled()
    public.locator('input').fill('Fixture reviewed')
    p.once('dialog',lambda d:d.dismiss())
    go.click()
    assert calls.count('admin_confirm_week_release')==i
    p.once('dialog',lambda d:d.accept())
    with p.expect_response('**/rpc/admin_confirm_week_release'):go.click()
   weekly.get_by_text('Published results',exact=False).wait_for()
   assert calls.count('admin_confirm_week_release')==2 and not public.count()
   print(width,'weekly scoring, private approval, public preview and publication passed')
   p.click('nav button:text-is("Selection groups")')
   template=p.locator('form').filter(has_text='Create all 14 OB groups')
   template.locator('select').select_option(g)
   p.once('dialog',lambda d:d.dismiss())
   template.locator('button').click()
   assert 'admin_build_weekly_groups' not in calls
   p.once('dialog',lambda d:d.accept())
   with p.expect_response('**/rpc/admin_build_weekly_groups'):template.locator('button').click()
   assert calls.count('admin_build_weekly_groups')==1
   calls.append('QUAL_TEST')
   p.click('nav button:text-is("Postseason")')
   p.locator('#content select').nth(0).select_option(s)
   p.locator('#content select').nth(1).select_option(g)
   review=p.get_by_text('Preview qualification for approval',exact=True)
   review.click()
   p.get_by_text('A tie crosses',exact=False).wait_for()
   assert p.locator('.qualification tr').count()==12
   review.click()
   lock=p.get_by_text('Lock these 10 participants',exact=True)
   lock.wait_for()
   p.get_by_label('Approval reason',exact=True).first.fill('Practice review')
   p.once('dialog',lambda d:d.dismiss())
   lock.click()
   assert 'admin_lock_postseason_qualification' not in calls
   p.once('dialog',lambda d:d.accept())
   lock.click()
   p.get_by_text('Qualification locked.',exact=False).wait_for()
   assert lock.is_disabled() and calls.count('admin_lock_postseason_qualification')==1
   p.get_by_role('button',name='Load approved rules',exact=True).click()
   p.get_by_text('Choose the approved scoring rules.',exact=True).wait_for()
   rules=p.locator('select[name=rules]')
   assert rules.locator('option').count()==2 and 'Official v2' in rules.inner_text()
   rules.select_option(g)
   p.locator('#content select').nth(0).select_option('')
   assert rules.input_value()=='' and not p.locator('.qualification').count()
   p.locator('#content select').nth(0).select_option(s)
   p.locator('#content select').nth(1).select_option(g)
   if draft_data:
    p.get_by_text('Load qualified participants',exact=True).click()
    positions=p.locator('select[aria-label^="Draft position"]')
    positions.first.wait_for()
    for i,r in enumerate(draft_data['entrants']):
     if i:assert positions.nth(i).locator('option:disabled').count()==i
     positions.nth(i).select_option(r['participant_id'])
    p.get_by_text('10 of 10 positions filled',exact=False).wait_for()
    order=p.locator('form').filter(has=p.get_by_role('heading',name='Approve draft order'))
    order.locator('select[name=mode]').select_option('fixed')
    order.locator('input[name=reason]').fill('Practice')
    p.once('dialog',lambda d:d.accept())
    with p.expect_response('**/rpc/admin_approve_postseason_draft_order'):order.locator('button').last.click()
    p.get_by_text('Simulate draft for approval',exact=True).click()
    box=p.locator('.draft-review')
    box.wait_for()
    assert box.locator('details').count()==10 and box.locator('td').count()==360
    assert 'Snake draft' in box.inner_text() and 'Sample QB' in box.inner_text()
    p.get_by_label('Approval reason',exact=True).first.fill('Reviewed practice')
    approve=p.get_by_text('Approve 90 reviewed picks',exact=True)
    p.once('dialog',lambda d:d.dismiss())
    approve.click()
    assert 'admin_approve_postseason_draft' not in calls
    p.once('dialog',lambda d:d.accept())
    with p.expect_response('**/rpc/admin_approve_postseason_draft'):approve.click()
    assert 'admin_publish_postseason_rosters' not in calls
    print(width,'draft order, named rosters and exact approval passed')
   print(width,'qualification, cutoff tie, lock and rule selection passed')
   p.get_by_text('Retrieve NFL statistics for review',exact=True).click()
   p.get_by_text('BUF 0 at KC 7',exact=True).wait_for()
   assert p.get_by_text('Unknown',exact=True).count()==3
   assert not p.get_by_text('Import reviewed scoring',exact=True).count()
   assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
   p.locator('#content select').nth(1).select_option('')
   assert not p.get_by_text('BUF 0 at KC 7',exact=True).count()
   assert not failures and calls.count('postseason-nfl-retrieval')==1
   p.click('nav button:text-is("Communications")')
   comm=p.locator('.communications-review')
   comm.get_by_label('Draft season').select_option(s)
   comm.get_by_text('8 of 10 rankings submitted',exact=False).wait_for()
   assert 'Check delivery' in comm.inner_text() and 'Issue invitation' in comm.inner_text()
   assert 'Sender accepted' in comm.inner_text() and 'Unconfirmed' in comm.inner_text()
   comm.get_by_label('Confirmation week').select_option(g)
   comm.get_by_text('Practice failure',exact=True).wait_for()
   assert 'Stopped' in comm.inner_text() and 'private@example.invalid' not in comm.inner_text()
   assert not any('queue_postseason' in k or 'issue_postseason' in k for k in calls)
   assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
   print(width,'communications review passed')
  except:
   print(failures,calls,p.locator('#status').inner_text(),p.locator('body').inner_text()[-460:]);raise
  import uuid
  uid=lambda:str(uuid.uuid4())
  pool=[dict(id=uid(),position=pos,team='BUF',name=pos+' player '+str(n)) for pos,count in [('QB',2),('RB',4),('WR',40),('TE',2),('K',2),('DST',2)] for n in range(count)]
  groups=[dict(id=uid(),group_number=n,required_picks=1,label='Test',options=[dict(id=uid(),name='Player '+str(n))]) for n in range(1,15)]
  data={'get_open_contests':[dict(week_id=g,season='Test',name='Week 1')],'get_open_entry_form':dict(groups=groups,bonus_questions=[dict(id=uid(),prompt='Total points?')])}
  def participant(route):
   req=route.request
   key=req.url.split('/')[-1]
   if key=='ob-postseason-preferences':
    if 'preferences' in req.post_data_json:
     choices=req.post_data_json['preferences']['WR']
     assert len(set(choices))==40 and choices[0]==pool[45]['id']
     route.fulfill(json=dict(status='submitted',receipt=g),headers={'access-control-allow-origin':'*'});return
    result=dict(status='open',deadline='2027-01-10T18:00:00Z',candidates=pool)
   else:result=data[key]
   route.fulfill(json=result,headers={'access-control-allow-origin':'*'})
  p.unroute('https://**/*');p.route('https://**/*',participant)
  base='http://127.0.0.1:%d/'%server.server_port
  client=os.getenv('PARTICIPANT_PATH','')
  p.goto(base+(client+'entry.html' if client else 'ob-public-entry/'))
  p.select_option('#week',g)
  p.fill('#name','Sample');p.fill('#email','test@example.invalid')
  p.wait_for_selector('#groups select')
  for select in p.locator('#groups select').all():select.select_option(index=1)
  p.fill('#prediction','43');p.click('#entry button')
  p.wait_for_selector('#review')
  assert p.is_disabled('#send') and 'Player 14' in p.inner_text('#summary')
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
  if client:
   calls_before=[]
   p.on('request',lambda req:calls_before.append(req.url) if req.url.startswith('https:') else None)
   p.click('#practice')
   assert p.is_hidden('#name') and p.is_hidden('#email')
   assert p.locator('#groups option').count()==112
   for sel in p.locator('#groups select').all():sel.select_option(index=1)
   p.fill('#prediction','42');p.click('#entry button')
   p.click('#back');p.locator('#groups select').first.select_option(index=2)
   p.click('#entry button');p.click('#send')
   p.wait_for_selector('#receipt')
   assert 'Dak Prescott' in p.inner_text('#accepted') and '42' in p.inner_text('#accepted')
   assert p.inner_text('#confirmation')=='PRACTICE ONLY' and p.locator('#accepted dd').count()==17
   assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
   p.click('#finish');assert not p.inner_text('#accepted')
   p.click('a[href="draft.html"]')
   p.click('#practiceDraft')
   p.select_option('[aria-label="WR rank 1"]',index=5)
   p.check('#confirm');p.click('#submit')
   p.get_by_text('Practice complete',exact=False).wait_for()
   p.get_by_text('Edit practice rankings',exact=True).click()
   assert not p.is_checked('#confirm') and not calls_before
   assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
   print(width,'weekly and draft local practice passed')
  p.goto(base+(client+'draft.html' if client else 'ob-postseason-draft/')+'#season='+s+'&token='+'a'*64)
  if client:p.get_by_text('Deadline:',exact=False).first.wait_for()
  first=p.locator('[aria-label="WR rank 1"]')
  first.select_option(index=39)
  assert '#' not in p.url and 'player 39' in first.locator('option:checked').inner_text()
  assert 'player 39' not in p.locator('[aria-label="WR rank 2"]').inner_text()
  p.check('#confirm');p.select_option('[aria-label="RB rank 1"]',index=3)
  assert not p.is_checked('#confirm') and p.is_disabled('#submit')
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
  p.check('#confirm');p.on('dialog',lambda d:d.accept());p.click('#submit')
  p.get_by_text('Preferences saved.',exact=False).wait_for()
  assert not failures
  print(width,'weekly review and 40-WR rankings passed')
  p.unroute('https://**/*')
  with open('tests/public-fixture.json') as fh: published=json.load(fh)
  def public_response(route):
   k=route.request.url.split('_')[-1]
   route.fulfill(json=published[k],headers={'access-control-allow-origin':'*'})
  p.route('https://**/*',public_response)
  p.goto(base+'ob-postseason-public/?season='+s)
  p.get_by_text('Published results loaded.',exact=True).wait_for()
  assert p.inner_text('.champion h3')==published['championship'][0]['participant_name']
  assert p.locator('#results details').count()==23
  for detail in p.locator('#results summary').all(): detail.click()
  assert p.locator('#results tbody tr').count()==230
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth') and not failures
  print(width,'public championship, 90 picks, 13 games passed')
  p.close()
 b.close()
server.shutdown()
