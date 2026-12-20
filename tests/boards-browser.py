"""Mocked owner and public standings browser regression tests."""
import os,uuid,threading,json
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from pathlib import Path
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),Quiet)
threading.Thread(target=server.serve_forever,daemon=True).start()
base='http://127.0.0.1:%d/'%server.server_port
with sync_playwright() as driver:
 browser=driver.chromium.launch(executable_path=os.environ.get('CHROMIUM'),args=['--no-sandbox'])
 for width in [360,1366]:
  page=browser.new_page(timezone_id='America/Los_Angeles',viewport={'width':width,'height':850})
  page.set_default_timeout(3500)
  decisions=[False,True]
  page.on('dialog',lambda d:d.dismiss() if decisions and not decisions.pop(0) else d.accept())
  approvals=[]
  invitations=[]
  group=dict(season='s',locked=False,mode=None,gate='preview',available=10,people=[dict(participant_id='id'+str(i),participant_name='Test '+str(i),standing=i,state='New',contact='a***@example.invalid') for i in range(1,11)])
  batches=[]
  clubs={1:'ATL',2:'BUF',3:'CHI',4:'CIN',5:'CLE',6:'DAL',7:'DEN',8:'DET',9:'GB',10:'TEN',11:'IND',12:'KC',13:'LV',14:'LAR'}
  calls=[]
  confirmed=[]
  bye_calls=[]
  bye_saved=[]
  field_calls=[]
  approved_field=[]
  field=dict(status='provisional',configured=False,approved=False,teams=[dict(team=t,conference=c,seed=i+1) for c,ts in [('AFC','DEN NE JAX PIT HOU BUF LAC'),('NFC','SEA CHI PHI CAR LAR SF GB')] for i,t in enumerate(ts.split())])
  fixtures=[dict(away=t.split()[0],home=t.split()[1],kickoff='2026-01-10T21:30:00Z') for t in ['LAR CAR','GB CHI','BUF JAX','SF PHI','LAC NE','HOU PIT']]
  bye_rows=[dict(team=t,position='QB',external_id=str(i),requested='2026-12-19',name='Bye '+t,state='available') for i,t in enumerate(['GB','IND'])]
  pool=[dict(player_id='p'+str(i),team_id='t',team='IND',position='WR',name='Receiver '+str(i),game_id='g',game_date='2026-12-06',state='available' if i else 'existing') for i in range(3)]
  pool.append(dict(player_id=None,team_id='u',team='GB',position='DST',name='Defense',game_id=None,game_date=None,state='available'))
  pool.append(dict(pool[1],player_id='q',name='Quarterback',position='QB'))
  plan=dict(season='draft',revision=0,teams=0,positions={k:dict(needed=v,added=0,verified=0) for k,v in zip(['QB','RB','WR','TE','K','DST'],[10,20,30,10,10,10])})
  pair=dict(source='O West',target='Other West',extra=10,existing=17,total=27)
  contacts=dict(through_week=2,people=[dict(name='Sample',contact='s***@example.invalid',last_week=2,state='Matched')],suggestions=[pair])
  person=dict(id='abc12345',name='Private name',alias=None)
  errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  def mock(route):
   req=route.request
   key=req.url.split('?')[0].split('/')[-1]
   data={'token':dict(access_token='synthetic',expires_in=3600),'get_admin_access':dict(authorized=True,role='owner'),
    'seasons':[dict(id='s',year=2025,name='Test season',status='active')],'owner_board_roster':[person]}.get(key,[])
   if key=='roster':
    num=int(req.url.split('/')[-2])
    calls.append(num)
    if num==11 and calls.count(11)==1:
     route.fulfill(status=502,headers={'access-control-allow-origin':'*'})
     return
    data=dict(team=dict(id=str(num),abbreviation=clubs[num]),season=dict(year=2026),athletes=[dict(position='offense',items=[dict(id=str(num),fullName='Sample '+str(num),position=dict(abbreviation='WR'),status=dict(type='active'))])])
   if key=='admin_consume_nfl_retrieval_limit':data=True
   if key=='owner_playoff_rosters':
    players=req.post_data_json['p_players']
    data=dict(year=2026,status='ready',rows=[dict(position='DST',team=t,name='Defense',state='available') for t in clubs.values()]+[dict(x,state='existing' if confirmed else 'available',assign=True,game_date='2027-01-10',opponent='SEA') for x in players])
   if key=='owner_confirm_playoff_rosters':
    body=req.post_data_json
    assert len(body['p_rows'])==14 and body['p_year']==2026 and all(x['position']=='WR' for x in body['p_rows'])
    confirmed.append(body)
    data=dict(added=14,players=14,defenses=0,assigned=14)
   if key=='owner_bye_rosters':
    bye_calls.append(req.post_data_json['p_fetch'])
    data=dict(status='pending') if len(bye_calls)==1 else dict(status='ready',rows=bye_rows)
   if key=='owner_add_bye_players':
    assert req.post_data_json==dict(p_season='s',p_rows=bye_rows)
    bye_saved.append(True)
    for x in bye_rows:x['state']='existing'
    data=dict(added=2)
   if key=='owner_playoff_schedule':
    field_calls.append(req.post_data_json)
    data=field
   if key=='owner_approve_playoff_schedule':
    assert req.post_data_json==dict(p_season='s',p_expected=field)
    approved_field.append(True)
    data=dict(games=6,teams=14)
   if key=='owner_pool_options':data=dict(status='ready',rows=pool)
   if key=='owner_add_pool_batch':
    batch=req.post_data_json
    assert batch==dict(p_season='s',p_rows=pool[1:4])
    batches.append(batch)
    for row in pool[1:4]:row['state']='existing'
    data=dict(added=3,players=2,defenses=1)
   if key=='owner_draft_group':data=group
   if key=='admin_approve_postseason_draft_order':
    assert req.post_data_json==dict(p_season='s',p_mode='fixed',p_order=['id'+str(i) for i in range(10,0,-1)],p_reason='Practice')
    group.update(mode='fixed')
    for i,r in enumerate(group['people']):r['draft_slot']=10-i
   if key=='owner_queue_draft_group':
    args=req.post_data_json
    assert args['p_expected']==group and args['p_selected']==['id'+str(i) for i in range(10,2,-1)]
    invitations.append(args)
    group.update(gate='none',available=0)
    data=8
   if key=='owner_ranking_plan':data=plan
   if key=='owner_update_ranking_plan':
    args=req.post_data_json
    assert args==dict(p_season='s',p_revision=plan['revision'],p_schedule=bool(plan['revision']),p_opens='2097-01-03T17:00:00.000Z',p_deadline='2097-01-04T22:00:00.000Z')
    plan.update(revision=1,opens_at=args['p_opens'],deadline_at=args['p_deadline'],scheduled=args['p_schedule'])
    data=plan
   if key=='admin_get_locked_postseason_qualification':
    route.fulfill(body='null',content_type='application/json',headers={'access-control-allow-origin':'*'})
    return
   if key=='admin_preview_postseason_qualification':
    data=dict(source='website',through_week=14,status='preview_ready',candidate_count=10,unpublished_weeks=0,candidates=[
     dict(participant_name='Test '+str(i),participant_id=str(i),weeks_played=12,total_points=100-i,provisional_rank=i) for i in range(1,11)])
   if key=='owner_legacy_contacts':data=dict(contacts,suggestions=[] if approvals else [pair])
   if key=='owner_confirm_legacy_name':
    approvals.append(req.post_data_json)
    route.fulfill(status=204,headers={'access-control-allow-origin':'*'})
    return
   if key=='owner_legacy_review':
    data=dict(weeks=2,through_week=2,records=2,matched=False,rows=[
     dict(name='Practice',played=2,calculated=40,published=40,matched=True,games=[dict(week=1,name='Practice',points=20),dict(week=2,name='Practice',points=20)]),
     dict(name='Other',published=27,matched=False)])
   if key=='owner_set_board_alias':
    body=req.post_data_json
    assert body['p_participant']==person['id'] and body['p_season']=='s'
    person['alias']=body['p_alias']
   if key=='regular_boards':
    year=req.post_data_json['p_year'] or 2025
    rows=[dict(alias=person['alias'],place=1,picks=20,bonus=5,points=25,weeks=1,week_number=n) for n in (None,1)] if person['alias'] else []
    if rows:rows.extend([dict(rows[1],alias='South'),dict(rows[1],alias='West',place=3,points=20,bonus=0)])
    data=dict(year=year,years=[2025,2024] if rows else [],rows=rows)
   route.fulfill(json=data,headers={'access-control-allow-origin':'*','content-range':'0-0/0'})
  page.route('https://**/*',mock)
  page.goto(base+os.getenv('BOARD_ADMIN','ob-admin/'))
  page.fill('#signin input[type=email]','test@example.invalid')
  page.fill('#signin input[type=password]','Synthetic-only')
  page.get_by_role('button',name='Sign in',exact=True).click()
  page.get_by_role('button',name='Seasons',exact=True).click()
  page.get_by_text('Check historical scores',exact=True).click()
  history=page.locator('.legacy-review')
  history.get_by_text('Practice',exact=True).click()
  history.get_by_text('Week 2 · 20 pts',exact=True).wait_for()
  assert history.locator('summary').first.inner_text()=='Other'
  history.get_by_text('s***@example.invalid',exact=True).wait_for()
  approval=history.get_by_text('Review name match',exact=True)
  approval.click()
  assert not approvals
  approval.click()
  approval.wait_for(state='detached')
  history.get_by_text('s***@example.invalid',exact=True).wait_for()
  assert approvals==[dict(p_season='s',p_expected=contacts,p_pair=pair)]
  page.get_by_label('Standings season').select_option('s')
  page.get_by_label('Participant and current visibility').select_option(person['id'])
  page.get_by_label('Public display name').fill('North'*8)
  page.get_by_text('Show on public standings',exact=True).click()
  page.get_by_text('Visibility saved.',exact=True).wait_for()
  assert person['alias']=='North'*8
  public=browser.new_page(viewport={'width':width,'height':850})
  public.set_default_timeout(3500)
  public.route('https://**/*',mock)
  public.goto(base+os.getenv('BOARD_RESULTS','ob-public-entry/results.html'))
  public.wait_for_selector('table')
  assert 'Private name' not in public.inner_text('body')
  assert public.evaluate('document.documentElement.scrollWidth<=innerWidth')
  public.select_option('#period','1')
  assert public.locator('tbody tr').all_text_contents()==['1'+'North'*8+'20525','1South20525','3West20020']
  assert public.locator('tbody tr.leader').count()==2
  assert '2 players share first place' in public.inner_text('#message')
  assert public.evaluate('document.documentElement.scrollWidth<=innerWidth')
  public.select_option('#year','2024')
  public.wait_for_selector('table[aria-label="2024 Season standings"]')
  page.get_by_text('Hide from public standings',exact=True).click()
  page.get_by_text('Visibility saved.',exact=True).wait_for()
  assert person['alias'] is None
  public.reload()
  public.get_by_text('No public results yet.').wait_for()
  assert not errors and not public.locator('table').count()
  print(width,'show, season, week, history and hide passed')
  page.click('nav button:text-is("Postseason")')
  page.locator('#content select').first.select_option('s')
  page.get_by_text('Qualification',exact=True).click()
  page.get_by_text('Provisional totals through Week 14',exact=False).wait_for()
  assert page.locator('.qualification tr').count()==11 and page.locator('.qualification th').count()==4
  assert not errors and page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  setup=page.get_by_text('Review draft setup and dates',exact=True)
  setup.click()
  page.get_by_label('Rankings open (Eastern)').fill('2097-01-03T12:00')
  page.get_by_label('Rankings due (Eastern)').fill('2097-01-04T17:00')
  page.get_by_text('Save private dates',exact=True).click()
  page.get_by_text('Private plan saved.',exact=False).wait_for()
  setup.click()
  page.get_by_text('Private plan ·',exact=False).wait_for()
  assert page.get_by_label('Rankings open (Eastern)').input_value()=='2097-01-03T12:00'
  assert page.get_by_text('Schedule preference window',exact=True).is_disabled()
  assert not errors and page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  plan.update(season='active',pool_locked=True,qualified=True,initialized=True,teams=14)
  setup.click()
  page.get_by_text('Check the saved times',exact=False).wait_for()
  schedule=page.get_by_text('Schedule preference window',exact=True)
  decisions.extend([False,True])
  schedule.click()
  assert not plan['scheduled']
  schedule.click()
  page.get_by_text('Ranking window scheduled.',exact=False).wait_for()
  assert plan['scheduled'] and schedule.count()==0 and not errors
  print(width,'Eastern private plan, cancel and schedule passed')
  dg=page.locator('.draft-group')
  load=dg.get_by_text('Review draft order and invitations',exact=True)
  load.click()
  dg.get_by_text('Practice only.',exact=False).wait_for()
  assert not dg.locator('input[type=checkbox]').count()
  dg.get_by_label('Preview round order').select_option('snake')
  assert '1, 20, 21, 40' in dg.locator('tr').nth(1).inner_text()
  dg.get_by_label('Slot for Test 1',exact=True).select_option('3')
  assert 'Test 3' in dg.locator('tr').nth(1).inner_text()
  group.update(locked=True,gate='ready',available=9,opens='2096-12-20T12:00:00Z',deadline='2096-12-25T12:00:00Z')
  group['people'][0]['state']='Submitted'
  load.click()
  dg.get_by_text('Reverse standings',exact=True).click()
  dg.get_by_label('Preview round order').select_option('fixed')
  dg.get_by_label('Group draft order reason').fill('Practice')
  dg.get_by_text('Review order for approval').click()
  dg.get_by_text('Approved draft order',exact=True).wait_for()
  dg.get_by_text('Select all new recipients').click()
  dg.get_by_label('Invite Test 2',exact=True).uncheck()
  dg.get_by_text('Review selected invitations').click()
  assert dg.locator('li').count()==8 and not invitations
  decisions.extend([False,True])
  send=dg.get_by_text('Queue 8 invitations')
  send.click()
  assert not invitations
  send.click()
  dg.get_by_text('8 invitations queued.',exact=False).wait_for()
  assert len(invitations)==1 and not errors and page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  print(width,'practice draft, swap, fixed order and reviewed group invitations passed')
  wc=page.locator('.wild-card')
  check=wc.get_by_text('Check playoff field',exact=True)
  check.click()
  wc.get_by_text('Projected seeds only.',exact=False).wait_for()
  assert wc.locator('ol li').count()==14 and wc.locator('button').count()==1
  field.update(status='ready',configured=True,games=fixtures)
  check.click()
  approve=wc.get_by_text('Approve 14 teams and 6 games',exact=True)
  approve.wait_for()
  assert wc.locator('ul li').count()==6 and '4:30 PM EST' in wc.inner_text()
  decisions.extend([False,True])
  approve.click()
  assert not approved_field
  approve.click()
  wc.get_by_text('14 teams and 6 games approved.',exact=False).wait_for()
  assert len(approved_field)==1 and not errors and page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  print(width,'projections, Eastern Wild Card review, cancellation and approval passed')
  section=page.locator('.pool-batch')
  section.get_by_text('Load playoff rosters').click()
  section.get_by_label('Playoff team').select_option('IND')
  section.get_by_label('Pool position').select_option('WR')
  assert section.get_by_label('IND · WR · Receiver 0',exact=False).is_disabled()
  section.get_by_text('Select visible',exact=True).click()
  section.get_by_label('Find player').fill('receiver 2')
  section.get_by_text('Deselect visible',exact=True).click()
  section.get_by_text('1 selected overall',exact=False).wait_for()
  section.get_by_text('Select visible',exact=True).click()
  section.get_by_label('Find player').fill('')
  section.get_by_label('Playoff team').select_option('')
  section.get_by_label('Pool position').select_option('DST')
  section.get_by_text('Select visible',exact=True).click()
  review=section.get_by_text('Review selections',exact=True)
  review.click()
  section.get_by_text('2 WR · 1 DST',exact=True).wait_for()
  section.get_by_text('Edit selections',exact=True).click()
  assert not batches and review.is_enabled()
  review.click()
  section.get_by_text('Add 3 to draft pool').click()
  section.get_by_text('Added 3 to the draft pool',exact=False).wait_for()
  section.get_by_text('4 already in pool',exact=False).wait_for()
  assert len(batches)==1 and not errors and page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  section.get_by_text('Fetch all 14 ESPN rosters').click()
  section.get_by_text('13 of 14 teams loaded',exact=False).wait_for(timeout=10000)
  section.get_by_text('Retry missing teams',exact=True).click()
  section.get_by_text('14 of 14 teams loaded',exact=False).wait_for()
  assert len(calls)==15 and calls.count(11)==2
  section.get_by_label('Pool position').select_option('WR')
  section.get_by_text('Select visible',exact=True).click()
  review.click()
  assert not confirmed and section.locator('ol li').count()==14
  section.get_by_text('Confirm 14 game assignments and add 14 to pool').click()
  section.get_by_text('14 already in pool',exact=False).wait_for()
  assert len(confirmed)==1 and len(calls)==15 and not errors
  print(width,'14-team retrieval, targeted retry and assignment review passed')
  section.get_by_text('Check bye teams',exact=True).click()
  section.get_by_text('First-round byes',exact=False).wait_for(timeout=6000)
  assert bye_calls==[True,False]
  section.get_by_text('Select visible',exact=True).click()
  review.click()
  section.get_by_text('This creates no game assignments.',exact=False).wait_for()
  assert not bye_saved
  section.get_by_text('Approve and add 2 from bye teams',exact=True).click()
  section.get_by_text('2 already in pool',exact=False).wait_for()
  assert len(bye_saved)==1 and not errors and page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  print(width,'bye roster pending, review and approval passed')
  page.locator('#content select').first.select_option('')
  assert not section.locator('input').count()
  print(width,'bulk filter, review, edit, add, refresh and season reset passed')
  public.close();page.close()
