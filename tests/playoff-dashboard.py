"""OB_SAMPLE from playoff-service.mjs. Browser uses only mocked backend responses."""
import os,json,uuid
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
  calls=[];errors=[];r['scoring_approved']=False
  def route(rt):
   req=rt.request
   if req.url=='https://fixture.invalid/':return rt.fulfill(content_type='text/html',body=Path('testbundle/boards/index.html').read_text())
   key=req.url.split('?')[0].split('/')[-1]
   calls.append(key)
   data={'token':dict(access_token='synthetic',expires_in=3600),'get_admin_access':dict(authorized=True,role='owner'),
    'seasons':[dict(id=s,year=2025,name='Replay',status='active')],'nfl_teams':teams,
    'nfl_games':[dict(id=g,season_id=s,home_team_id=teams[0]['id'],away_team_id=teams[1]['id'],kickoff_at=r['kickoff'])],
    'admin_get_postseason_scoring_requirements':r,'postseason-nfl-retrieval':v,
    'admin_preview_postseason_game_points':scores,
    'admin_get_postseason_yardage_record':dict(player_id=pid,season_id=s,game_id=g,passing=50,rushing=0,receiving=0)}.get(key,[])
   if key=='admin_import_reviewed_postseason_scoring':
    body=req.post_data_json
    assert len(body['p_events'])==7 and len(body['p_yardage'])==len(r['roster'])
    assert body['p_home']==16 and body['p_away']==3
    data=dict(event_count=7,yardage_count=len(r['roster']),approved=False)
   if key in ['admin_approve_postseason_game_points','admin_reopen_postseason_game']:
    assert req.post_data_json['p_expected']==scores
    r['scoring_approved']=key.startswith('admin_approve')
   if key=='admin_correct_postseason_yardage':
    assert req.post_data_json['p_player']==pid and req.post_data_json['p_expected']['passing']==50 and req.post_data_json['p_pass']==75
   rt.fulfill(json=data,headers={'access-control-allow-origin':'*'})
  page.route('**/*',route);page.on('dialog',lambda d:d.accept());page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto('https://fixture.invalid/')
  page.fill('input[type=email]','tester@example.invalid');page.fill('#signin input[type=password]','fixture');page.click('#signin button')
  page.click('nav button:text-is("Postseason")')
  page.locator('#content select').nth(0).select_option(s)
  page.locator('#content select').nth(1).select_option(g)
  click=lambda text:page.get_by_role('button',name=text,exact=True).click()
  click('Retrieve NFL statistics for review')
  page.get_by_text('LAC 3 at NE 16',exact=True).wait_for()
  page.get_by_label('Import review reason').fill('Synthetic gamebook review')
  click('Import reviewed scoring')
  assert 'admin_import_reviewed_postseason_scoring' not in calls
  fields=page.locator('fieldset').filter(has_text='Verify missing yards').locator('input')
  assert fields.count()>0
  manual=page.locator('.yardage-row:has(small) input')
  partial=page.locator('.yardage-row:not(:has(small)) input')
  assert manual.count()>0 and partial.count()>1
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
  page.close();print(width,'review, missing yards, import, approval, reopening, correction passed')
 browser.close()
