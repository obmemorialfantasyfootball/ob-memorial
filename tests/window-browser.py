"""Weekly window browser regression tests."""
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
  writes=[]
  def mock(route):
   req=route.request
   key=req.url.split('?')[0].split('/')[-1]
   data={'token':dict(access_token='synthetic',expires_in=3600),'get_admin_access':dict(authorized=True,role='owner'),
    'weeks':[dict(id='w',name='Fixture',week_number=1,slate_date='2026-11-01',status='draft',opens_at='2026-10-30T17:00:00Z',deadline_at='2026-11-01T18:00:00Z')],
    'contests':[dict(id='c',name='Regular',kind='regular')]}.get(key,[])
   if key in ('admin_create_week','admin_edit_week'):writes.append(req.post_data_json)
   route.fulfill(json=data,headers={'access-control-allow-origin':'*','content-range':'0-0/0'})
  page.route('https://**/*',mock)
  page.goto(base+os.getenv('PORTAL_PATH','ob-admin/'))
  page.fill('#signin input[type=email]','test@example.invalid')
  page.fill('#signin input[type=password]','Synthetic-only')
  page.get_by_role('button',name='Sign in',exact=True).click()
  page.get_by_role('button',name='Weekly contests',exact=True).click()
  create=page.locator('form').filter(has=page.get_by_role('heading',name='Create draft week'))
  edit=page.locator('form').filter(has=page.get_by_role('heading',name='Edit draft week'))
  create.locator('select').select_option('c')
  create.locator('[name=p_number]').fill('2')
  create.locator('[name=p_name]').fill('Test')
  create.locator('[name=p_slate]').fill('2026-11-01')
  assert create.locator('[name=p_deadline]').input_value()=='2026-11-01T13:00'
  create.locator('[name=p_opens]').fill('2026-11-01T01:30')
  create.locator('button').click()
  assert 'twice' in create.inner_text() and not writes
  create.locator('[name=p_opens]').fill('2026-10-30T13:00')
  assert 'EDT' in create.inner_text() and 'EST' in create.inner_text()
  with page.expect_request('**/admin_create_week'):create.locator('button').click()
  edit.locator('select').select_option('w')
  assert edit.locator('[name=p_name]').input_value()=='Fixture'
  assert edit.locator('[name=p_opens]').input_value()=='2026-10-30T13:00'
  with page.expect_response('**/admin_edit_week'):edit.locator('button').click()
  assert len(writes)==2
  for w in writes:
   assert w['p_opens']=='2026-10-30T17:00:00.000Z' and w['p_deadline']=='2026-11-01T18:00:00.000Z'
  print(width,'week create and edit passed')
  page.close()
