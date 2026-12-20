"""Replay an admin preview export with game, schedule and roster keys. All requests are mocked."""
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
  fixture=json.loads(Path(os.environ['PREVIEW_FILE']).read_text())
  game=fixture['game']
  attempted=[];health=dict(date=fixture['schedule']['data']['date'],items=[dict(name='NFL schedule',state='ready',refreshed=fixture['schedule']['refreshed'])],changes=[])
  def mock(route):
   req=route.request
   name=req.url.split('?')[0].split('/')[-1]
   result={'admin_nfl_refresh_status':health,'token':dict(access_token='synthetic',expires_in=3600),'get_admin_access':dict(authorized=True,role='owner'),
    'admin_upcoming_matchups':[game],'seasons':[dict(id='season',name='Test season',year=game['year'],status='draft')]}.get(name,[])
   if name=='admin_nfl_preview':
    key=req.post_data_json['p_key']
    result=fixture[key.split(':')[0]]
   if name=='admin_lookup_player_ids':
    result=[dict(external_id=i,player_id=None) for i in req.post_data_json['p_ids']]
   if name in ['ob-nfl-schedule','roster','admin_consume_nfl_retrieval_limit','admin_save_matchup','admin_import_schedule_batch']:attempted.append(name)
   route.fulfill(json=result,headers={'access-control-allow-origin':'*','content-range':'0-0/0'})
  page.route('https://**/*',mock)
  page.clock.set_fixed_time(fixture['schedule']['refreshed'])
  page.goto(base+os.getenv('PORTAL_PATH','ob-admin/'))
  page.fill('#signin input[type=email]','test@example.invalid')
  page.fill('#signin input[type=password]','Synthetic-only')
  page.get_by_role('button',name='Sign in',exact=True).click()
  page.get_by_label('Game date (Eastern time)').fill(fixture['schedule']['data']['date'])
  page.get_by_text('Find NFL games',exact=True).click()
  n=len(fixture['schedule']['data']['games'])
  page.get_by_text(str(n)+' games found.',exact=False).wait_for()
  page.get_by_text('Find both rosters',exact=True).click()
  total=sum(len(r['players']) for r in fixture['roster']['data']['rosters'])
  page.get_by_text(str(total)+' found',exact=False).wait_for()
  assert page.get_by_text('ESPN preview from',exact=False).count()==2
  assert page.locator('.matchup input[type=checkbox]').count()==total
  page.get_by_text('1 of 1 ready',exact=False).wait_for()
  health['items'][0]['state']='failed'
  health['changes']=[dict(label='IND at TEN',reason='Kickoff changed')]
  page.get_by_text('Refresh status',exact=True).click()
  page.get_by_text('Refresh failed.',exact=False).wait_for()
  page.get_by_text('Kickoff changed.',exact=False).wait_for()
  assert not attempted
  print(width,n,'games',total,'players. Both previews, zero writes and zero provider requests.')
  page.close()
