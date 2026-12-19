"""Draft builder regression against mocked Supabase calls."""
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
  groups=[dict(number=n,id=str(n),category=c,label=c,saved=[]) for n,c in enumerate(['QB']*2+['RB']*4+['WR']*4+['TE','K','NFC','AFC'],1)]
  players=[dict(name='One',club='BUF',category='QB',game='g',player='p',team='b',matchup='BUF at GB'),
   dict(name='Two',club='GB',category='QB',game='g',player='q',team='a',matchup='BUF at GB'),
   dict(name='Green Bay D/ST',club='GB',category='NFC',game='g',player=None,team='a',matchup='BUF at GB')]
  calls=[]
  def mock(route):
   req=route.request
   key=req.url.split('?')[0].split('/')[-1]
   result={'token':dict(access_token='synthetic',expires_in=3600),'get_admin_access':dict(authorized=True,role='owner'),
    'weeks':[dict(id='w',name='Test week',status='draft',slate_date='2026-11-01',contests=dict(season_id='s'))],
    'admin_sheet_builder':dict(groups=groups,candidates=players)}.get(key,[])
   if key=='admin_add_sheet_batch':
    body=req.post_data_json
    calls.append(body)
    for p in body['p_items']:
     groups[int(p['grp'])-1]['saved'].append(dict(player=p['player'],team=p['team'],name='Saved'))
    result=len(body['p_items'])
   route.fulfill(json=result,headers={'access-control-allow-origin':'*','content-range':'0-0/0'})
  page.route('https://**/*',mock)
  page.goto(base+os.getenv('PORTAL_PATH','ob-admin/'))
  page.fill('#signin input[type=email]','test@example.invalid')
  page.fill('#signin input[type=password]','Synthetic-only')
  page.get_by_role('button',name='Sign in',exact=True).click()
  page.get_by_role('button',name='Selection groups',exact=True).click()
  page.get_by_label('Sheet draft').select_option('w')
  box=page.locator('.sheet-builder')
  group=box.get_by_label('Target group')
  choices=box.locator('.sheet-choices button')
  box.get_by_label('Search eligible options').fill('One')
  assert choices.count()==1
  choices.click()
  box.get_by_text('Undo One',exact=False).click()
  choices.click()
  group.select_option('2')
  assert choices.count()==1 and 'Two' in choices.first.inner_text()
  choices.click()
  group.select_option('13')
  assert choices.count()==1 and 'Green Bay' in choices.first.inner_text()
  choices.click()
  assert not calls
  box.get_by_text('Save draft options').click()
  box.get_by_text('3 saved to draft.',exact=False).wait_for()
  box.get_by_text('3 of 14 groups have options · 0 unsaved.',exact=False).wait_for()
  assert len(calls)==1 and calls[0]['p_week']=='w'
  assert [i['grp'] for i in calls[0]['p_items']]==['1','2','13']
  assert box.get_by_text('Save draft options').is_disabled()
  assert box.evaluate('e=>e.scrollWidth<=e.clientWidth')
  print(width,'search, undo, eligibility, defense, duplicate filter and single batch save passed')
  page.close()
