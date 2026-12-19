"""Two-team reviewed import. Mock ESPN and Supabase."""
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
  page.set_default_timeout(4500)
  page.on('dialog',lambda d:d.accept())
  writes=[];calls=[]
  game=dict(id='g',away='IND',home='TEN',year=2096,kickoff='2096-12-16T18:00:00Z',assigned=[dict(external_id='11',name='Player 11',team='IND',position='QB')])
  def mock(route):
   req=route.request
   key=req.url.split('?')[0].split('/')[-1]
   calls.append(key)
   result={'token':dict(access_token='synthetic',expires_in=3600),'get_admin_access':dict(authorized=True,role='owner'),
    'admin_consume_nfl_retrieval_limit':True,'admin_upcoming_matchups':[game]}.get(key,[])
   if key=='roster':
    assert 'authorization' not in req.headers and 'apikey' not in req.headers
    team=req.url.split('/')[-2]
    code={'11':'IND','10':'TEN'}[team]
    players=[dict(id=i,fullName='Player '+i,position=dict(abbreviation='QB'),status=dict(type='active')) for i in [team,team+'1','999']]
    result=dict(team=dict(id=team,abbreviation=code),season=dict(year=game['year']),athletes=[dict(position='offense',items=players)])
   if key=='admin_lookup_player_ids':
    result=[dict(external_id=i,player_id=None) for i in req.post_data_json['p_ids']]
   if key=='admin_save_matchup':
    writes.append(req.post_data_json)
    result=dict(added=3,unchanged=0)
   route.fulfill(json=result,headers={'access-control-allow-origin':'*','content-range':'0-0/0'})
  page.route('https://**/*',mock)
  page.goto(base+os.getenv('PORTAL_PATH','ob-admin/'))
  page.fill('#signin input[type=email]','test@example.invalid')
  page.fill('#signin input[type=password]','Synthetic-only')
  page.get_by_role('button',name='Sign in',exact=True).click()
  box=page.locator('.matchup')
  box.get_by_text('Find both rosters').click()
  box.get_by_text('6 found · 1 already saved · 2 need review').wait_for()
  assert box.locator('input:disabled').count()==3 and not writes
  assert calls.count('admin_consume_nfl_retrieval_limit')==2
  for b in box.get_by_text('Select available').all():b.click()
  assert box.locator('input:checked').count()==3
  assert box.evaluate('e=>e.scrollWidth<=e.clientWidth')
  box.get_by_text('Save reviewed players (3)').click()
  box.get_by_text('3 added · 0 unchanged.',exact=False).wait_for()
  assert len(writes)==1 and writes[0]['p_game']=='g'
  assert sorted((p['club'],p['external_id']) for p in writes[0]['p_players'])==[('IND','111'),('TEN','10'),('TEN','101')]
  game['year']=2095
  box.get_by_text('Find both rosters').click()
  box.get_by_text('The ESPN season does not match',exact=False).wait_for()
  assert not box.locator('input').count() and len(writes)==1
  print(width,'both clubs, saved player, conflict, review, one batch and season mismatch passed')
  page.close()
