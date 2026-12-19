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
s,g=v['season'],v['requirements']['game_id']
with sync_playwright() as tool:
 b=tool.chromium.launch(executable_path=os.environ.get('CHROMIUM'),args=['--no-sandbox'])
 for width in [390,1366]:
  p=b.new_page(viewport={'width':width,'height':850})
  p.set_default_timeout(3500)
  failures=[];calls=[]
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
    'seasons':[dict(id=s,year=2026,name='Test season')],
    'nfl_games':[dict(id=g,season_id=s,home_team_id='h',away_team_id='a',kickoff_at='2026-01-11T18:00:00Z')],
    'nfl_teams':[dict(id='h',abbreviation='KC'),dict(id='a',abbreviation='BUF')],
    'postseason-nfl-retrieval':v}.get(key,[])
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
   p.click('nav button:text-is("Postseason")')
   p.locator('#content select').nth(0).select_option(s)
   p.locator('#content select').nth(1).select_option(g)
   p.get_by_text('Retrieve NFL statistics for review',exact=True).click()
   p.get_by_text('BUF 0 at KC 7',exact=True).wait_for()
   assert p.get_by_text('Unknown',exact=True).count()==3
   assert not p.get_by_text('Import reviewed scoring',exact=True).count()
   assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
   p.locator('#content select').nth(1).select_option('')
   assert not p.get_by_text('BUF 0 at KC 7',exact=True).count()
   assert not failures and calls.count('postseason-nfl-retrieval')==1
   print(width,'passed')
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
  p.goto(base+'ob-public-entry/')
  p.select_option('#week',g)
  p.fill('#name','Sample');p.fill('#email','test@example.invalid')
  p.wait_for_selector('#groups select')
  for select in p.locator('#groups select').all():select.select_option(index=1)
  p.fill('#prediction','43');p.click('#entry button')
  p.wait_for_selector('#review')
  assert p.is_disabled('#send') and 'Player 14' in p.inner_text('#summary')
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
  p.goto(base+'ob-postseason-draft/#season='+s+'&token='+'a'*64)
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
  p.close()
 b.close()
server.shutdown()
