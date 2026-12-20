"""OB_SAMPLE from playoff-service.mjs. Browser uses only mocked backend responses."""
import os,json,uuid,hashlib
from urllib.parse import urlsplit,parse_qs
from pathlib import Path
from playwright.sync_api import sync_playwright
v=json.load(open(os.environ['OB_SAMPLE']))
r=v['requirements'];s=v['season'];g=r['game_id'];player=r['roster'][0];pid=player['player_id']
teams=[dict(id=str(uuid.uuid4()),abbreviation=c) for c in (r['home_team'],r['away_team'])]
scores=dict(players=[dict(player_id=pid,yardage_points=2,event_points=4,total=6)],defenses=[dict(team_id=t['id'],event_points=0) for t in teams])
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ['CHROMIUM'],args=['--no-sandbox'])
 for width in [390,1366]:
  page=browser.new_page(viewport={'width':width,'height':890})
  page.set_default_timeout(4500)
  totals=dict(approved_games=12,standings=[dict(participant_name='Practice '+str(i),participant_id=str(uuid.uuid4()),total=100-i,provisional_rank=i) for i in range(1,11)],publishable=False)
  bowl=dict(state='open',game=g,away='BUF',home='DET',kickoff='2097-02-10T23:30:00Z',people=[dict(id=x['participant_id'],name=x['participant_name'],seed=x['provisional_rank'],state='Pending') for x in totals['standings']])
  issued=[];picks=[]
  v['summary']['header']['competitions']=[dict(id=r['external_game_id'],competitors=[dict(team=dict(id='24',abbreviation='LAC')),dict(team=dict(id='17',abbreviation='NE'))])]
  core=dict(passing=159,rushing=57,receiving=0)
  r.update(existing_yardage_count=0,home_score=16,away_score=3)
  calls=[];errors=[];r['scoring_approved']=False
  def route(rt):
   req=rt.request
   if req.url=='https://fixture.invalid/':return rt.fulfill(content_type='text/html',body=Path('testbundle/boards/index.html').read_text())
   key=req.url.split('?')[0].split('/')[-1]
   if req.url.startswith('https://sports.core.api.espn.com/'):
    assert 'authorization' not in req.headers and 'apikey' not in req.headers
    if '/roster/'+player['external_player_id']+'/' not in req.url:return rt.fulfill(status=404,headers={'access-control-allow-origin':'*'})
    data={'$ref':req.url,'competition':{'$ref':req.url.split('/competitors/')[0]},'splits':dict(id='0',name='game',categories=[dict(name=k,stats=[dict(name=k+'Yards',value=t)]) for k,t in core.items()])}
    return rt.fulfill(json=data,headers={'access-control-allow-origin':'*'})
   if key=='super-bowl.html':return rt.fulfill(content_type='text/html',body=Path('testbundle/boards/super-bowl.html').read_text())
   if key=='ob-super-bowl':
    b=req.post_data_json
    assert b['season']==s and hashlib.sha256(b['token'].encode()).hexdigest()==issued[-1]
    if 'total' in b:
     assert (b['total'],b['margin'])==(51,3) and not picks
     picks.append(b)
     return rt.fulfill(json=dict(status='saved'),headers={'access-control-allow-origin':'*'})
    return rt.fulfill(json=dict(status='submitted' if picks else 'open',**bowl),headers={'access-control-allow-origin':'*'})
   calls.append(key)
   data={'token':dict(access_token='synthetic',expires_in=3600),'get_admin_access':dict(authorized=True,role='owner'),
    'seasons':[dict(id=s,year=2025,name='Replay',status='active')],'nfl_teams':teams,
    'nfl_games':[dict(id=g,season_id=s,home_team_id=teams[0]['id'],away_team_id=teams[1]['id'],kickoff_at=r['kickoff'])],
    'admin_get_postseason_scoring_requirements':r,'postseason-nfl-retrieval':v,
    'admin_preview_postseason_game_points':scores,
    'admin_get_postseason_yardage_record':dict(player_id=pid,season_id=s,game_id=g,passing=50,rushing=0,receiving=0)}.get(key,[])
   if key=='owner_sb_links':
    args=req.post_data_json
    if 'p_hash' in args:
     assert args['p_game']==g and args['p_person']==bowl['people'][0]['id'] and 'token' not in args
     issued.append(args['p_hash'])
     bowl['people'][0]['state']='Link issued'
    data=bowl
   if key=='admin_preview_postseason_standings':data=totals
   if key in ('admin_publish_postseason_standings','admin_publish_postseason_championship'):
    assert req.post_data_json==dict(p_season=s,p_expected=totals,p_reason='Practice publication')
   if key=='admin_approve_postseason_yardage_policy':
    assert req.post_data_json==dict(p_season=s,p_pass=20,p_rush=10,p_receive=10,p_rounding='fractional',p_reason='Original letter rehearsal')
   if key=='admin_import_reviewed_postseason_scoring':
    body=req.post_data_json
    assert len(body['p_events'])==7 and len(body['p_yardage'])==len(r['roster'])
    assert body['p_home']==16 and body['p_away']==3
    data=dict(event_count=7,yardage_count=len(r['roster']),approved=False)
   if key in ['admin_approve_postseason_game_points','admin_reopen_postseason_game']:
    assert req.post_data_json['p_expected']==scores
    r['scoring_approved']=key.startswith('admin_approve')
   if key=='admin_postseason_yardage_review':
    data=[dict(season_id=s,game_id=g,player_id=pid,passing=75,rushing=57,receiving=0)]
   if key=='admin_correct_postseason_yardage' and r['existing_yardage_count']:
    b=req.post_data_json
    assert b['p_expected']['passing']==75 and b['p_pass']==159 and b['p_rush']==57 and b['p_receive']==0 and '401772978' in b['p_reason']
   elif key=='admin_correct_postseason_yardage':
    assert req.post_data_json['p_player']==pid and req.post_data_json['p_expected']['passing']==50 and req.post_data_json['p_pass']==75
   rt.fulfill(json=data,headers={'access-control-allow-origin':'*'})
  page.route('**/*',route);page.on('dialog',lambda d:d.accept());page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto('https://fixture.invalid/')
  page.fill('input[type=email]','tester@example.invalid');page.fill('#signin input[type=password]','fixture');page.click('#signin button')
  page.click('nav button:text-is("Postseason")')
  page.locator('#content select').nth(0).select_option(s)
  page.locator('#content select').nth(1).select_option(g)
  guide=page.locator('.playoff-guide')
  guide.locator('summary').click()
  assert '29.3 points' in guide.inner_text()
  assert guide.locator('button').count()==16
  for jump in guide.locator('button').all():
   jump.click()
   assert jump.inner_text()=='Go to control',jump.get_attribute('aria-label')
  assert not any(k.startswith(('admin_approve','admin_publish','owner_queue')) for k in calls)
  guide.locator('summary').click()
  page.locator('.bowl').get_by_text('Review Super Bowl predictions').click()
  page.get_by_text('Create link',exact=True).first.click()
  link=page.get_by_label('Private link for Practice 1',exact=True).input_value()
  assert link.split('#')[0]=='https://obmemorialfantasyfootball.github.io/ob-memorial/postseason/super-bowl.html'
  assert hashlib.sha256(parse_qs(urlsplit(link).fragment)['token'][0].encode()).hexdigest()==issued[-1]
  private=browser.new_page(viewport={'width':width,'height':890})
  private.route('**/*',route);private.set_default_timeout(3500);private.on('dialog',lambda d:d.accept())
  private.goto(link)
  private.get_by_text('BUF vs. DET').wait_for()
  assert '#' not in private.url and private.evaluate('document.documentElement.scrollWidth<=innerWidth')
  private.fill('[name=total]','51');private.fill('[name=margin]','52');private.click('button')
  assert not picks
  private.fill('[name=margin]','3');private.click('button')
  private.get_by_text('Predictions saved.',exact=False).wait_for()
  private.goto('about:blank');private.goto(link)
  private.get_by_text('already on file',exact=False).wait_for()
  assert not private.locator('form').is_visible() and len(picks)==1
  private.close()
  print(width,'private link, validation, submit, replay passed')
  policy=page.locator('form').filter(has=page.get_by_role('heading',name='Approve yardage policy'))
  assert [policy.locator('[name='+k+']').input_value() for k in ('pass','rush','receive','rounding')]==['20','10','10','fractional']
  policy.locator('[name=reason]').fill('Original letter rehearsal')
  policy.get_by_role('button').click()
  policy.get_by_text('Completed.',exact=False).wait_for()
  click=lambda text:page.get_by_role('button',name=text,exact=True).click()
  click('Retrieve NFL statistics for review')
  page.get_by_text('LAC 3 at NE 16',exact=True).wait_for()
  assert page.get_by_text('Open ESPN box score',exact=False).first.get_attribute('href')=='https://www.espn.com/nfl/boxscore/_/gameId/401772978'
  click('Use 0 · ESPN player report')
  page.get_by_label('Import review reason').fill('Synthetic gamebook review')
  click('Import reviewed scoring')
  assert 'admin_import_reviewed_postseason_scoring' not in calls
  fields=page.locator('fieldset').filter(has_text='Verify missing yards').locator('input')
  assert fields.count()>0
  manual=page.locator('.yardage-row:has(small) input')
  partial=page.locator('.yardage-row:not(:has(small)) input')
  assert manual.count()>0 and partial.count()>1
  partial=page.locator('.yardage-row:not(:has(small)):not(:has(.yardage-choice)) input')
  partial.first.fill('17')
  bulk='Verify blanks as zero for players with stats'
  click(bulk)
  assert partial.first.input_value()=='17' and partial.last.input_value()=='0'
  assert all(x.input_value()=='' for x in manual.all())
  click('Show unresolved only')
  assert partial.first.is_hidden() and manual.first.is_visible()
  click('Undo zero fill')
  assert partial.last.is_visible() and partial.first.input_value()=='17' and partial.last.input_value()==''
  click('Show all players')
  partial.first.fill('')
  click(bulk)
  click('Import reviewed scoring')
  assert 'admin_import_reviewed_postseason_scoring' not in calls
  for field in manual.all():field.fill('0')
  assert '0 of ' in page.locator('.yardage-check [role=status]').inner_text()
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  click('Import reviewed scoring')
  page.get_by_text('Imported, not approved.',exact=False).wait_for()
  assert not r['scoring_approved']
  click('Preview game points')
  page.get_by_role('button',name='Approve reviewed game points',exact=True).wait_for()
  page.locator('input[aria-label="Approval reason"]').fill('Mock review')
  click('Approve reviewed game points')
  page.get_by_text('Completed. Refresh the preview to verify.',exact=True).wait_for()
  assert r['scoring_approved']
  def form(name):return page.locator('form').filter(has=page.get_by_role('heading',name=name,exact=True))
  f=form('Reopen approved game')
  f.get_by_label('Reason').fill('Fix passing yards');click('Reopen approved game')
  f.get_by_text('Completed.',exact=False).wait_for()
  assert not r['scoring_approved']
  f=form('Correct player yardage')
  f.locator('select').select_option(pid)
  f.get_by_text('Saved yards loaded.',exact=False).wait_for()
  assert f.get_by_label('Passing').input_value()=='50'
  for label,value in [('Passing','75'),('Receiving','0'),('Rushing','0'),('Source','Test'),('Reason','Practice')]:f.get_by_label(label).fill(value)
  click('Correct player yardage');f.get_by_text('Completed.',exact=False).wait_for()
  assert not errors and 'admin_correct_postseason_yardage' in calls and not any('publish' in k for k in calls)
  r['existing_yardage_count']=1
  core['passing']=160
  click('Retrieve NFL statistics for review')
  page.get_by_text('Conflict · passing',exact=False).wait_for()
  assert not page.get_by_text('Approve ESPN correction',exact=True).count()
  core['passing']=159
  click('Retrieve NFL statistics for review')
  click('Approve ESPN correction')
  page.get_by_text('Correction saved.',exact=False).wait_for()
  assert calls.count('admin_correct_postseason_yardage')==2
  print(width,'ESPN suggestion, conflict block and owner correction passed')
  click('Preview final championship for publication')
  page.get_by_text('Approve all 13 games before publishing',exact=False).wait_for()
  totals['approved_games']=13
  totals['standings'][1].update(provisional_rank=1,total=99)
  click('Preview final championship for publication')
  page.get_by_text('First place is tied.',exact=False).wait_for()
  assert not any('publish' in k for k in calls)
  totals['standings'][1].update(provisional_rank=2,total=98)
  for preview,approve in [('Preview standings for public update','Publish standings and game results'),('Preview final championship for publication','Publish final championship')]:
   click(preview)
   page.get_by_role('button',name=approve,exact=True).wait_for()
   assert totals['standings'][0]['participant_id'] not in page.inner_text('body')
   page.locator('input[aria-label="Approval reason"]').fill('Practice publication')
   click(approve)
   page.get_by_text('Completed. Refresh the preview to verify.',exact=True).wait_for()
  assert [k for k in calls if 'publish' in k]==['admin_publish_postseason_standings','admin_publish_postseason_championship'] and not errors
  page.close();print(width,'review, missing yards, import, approval, reopening, correction passed')
 browser.close()
