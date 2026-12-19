"""Local-only UI checks. Stub challenge and network, leave deployment settings disabled."""
import os,uuid,threading,json
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from pathlib import Path
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),Quiet)
threading.Thread(target=server.serve_forever,daemon=True).start()
base='http://127.0.0.1:%d/ob-public-entry/'%server.server_port
uid=lambda:str(uuid.uuid4())
week=uid()
groups=[dict(number=i,id=uid(),label='Sample',required_picks=1,options=[dict(id=uid(),name='Player '+str(i))]) for i in range(1,15)]
bonus=uid()
config=Path('ob-public-entry/config.js').read_text()
assert 'submissionEnabled:false' in config
with sync_playwright() as driver:
 browser=driver.chromium.launch(executable_path=os.environ.get('CHROMIUM'),args=['--no-sandbox'])
 for width in [390,1366]:
  page=browser.new_page(viewport={'width':width,'height':850})
  page.set_default_timeout(3200)
  receipts={};calls=[];errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  def mock(route):
   req=route.request
   if req.url.startswith(base):
    if req.url.endswith('config.js'):
     return route.fulfill(content_type='application/javascript',body=config.replace('submissionEnabled:false','submissionEnabled:true'))
    return route.continue_()
   if req.url.startswith('https://challenges.cloudflare.com/'):
    return route.fulfill(content_type='application/javascript',body="window.turnstile={render:(a,b)=>{b.callback('mock');return 1},remove:()=>{}}")
   key=req.url.split('/')[-1]
   status=200
   if key=='get_open_contests':data=[dict(week_id=week,season='Test',name='Week 1')]
   elif key=='get_open_entry_form':data=dict(groups=groups[::-1],bonus_questions=[dict(id=bonus,prompt='Total points?')])
   elif key=='ob-weekly-entry':
    x=req.post_data_json
    assert x['token']=='mock' and x['options']==[g['options'][0]['id'] for g in groups] and x['bonus']=={bonus:43}
    email=x['email'].lower();calls.append(email)
    if email in receipts:status=409;data={}
    elif email.startswith('lost'):return route.abort()
    else:
     receipts[email]=uid();status=201;data=dict(confirmation=receipts[email])
   else:return route.abort()
   route.fulfill(status=status,json=data,headers={'Access-Control-Allow-Origin':'*'})
  page.route('**/*',mock)
  page.goto(base)
  def submit(email):
   page.select_option('#week',week)
   page.wait_for_selector('#groups select')
   page.fill('#email',email);page.fill('#name','Sample')
   for field in page.locator('#groups select').all():field.select_option(index=1)
   page.fill('#prediction','43');page.click('#entry button')
   page.wait_for_selector('#send:enabled')
   page.evaluate("document.querySelector('#send').click();document.querySelector('#send').click()")
  for email in ['one@example.invalid','two@example.invalid']:
   submit(email)
   page.wait_for_selector('#receipt')
   assert page.locator('#accepted dt').all_text_contents()[2:16]==['Group '+str(i) for i in range(1,15)]
   assert page.inner_text('#confirmation')==receipts[email]
   assert page.locator('#accepted dd').count()==17 and 'Player 14' in page.inner_text('#accepted')
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
   page.emulate_media(media='print')
   assert page.is_hidden('#finish') and page.is_visible('#accepted')
   page.emulate_media(media='screen')
   page.click('#finish')
   assert not page.input_value('#email') and not page.text_content('#confirmation') and not page.text_content('#summary')
  submit('ONE@example.invalid')
  page.get_by_text('Entry not accepted.',exact=False).wait_for()
  assert page.is_hidden('#receipt') and page.is_disabled('#send')
  page.click('#back')
  page.select_option('#week','')
  submit('lost@example.invalid')
  page.get_by_text('Confirmation unavailable.',exact=False).wait_for()
  assert page.is_hidden('#receipt') and len(calls)==4 and not errors,errors
  print(width,'receipts, shared device, double click, duplicate and lost response passed')
  page.close()
 browser.close()
server.shutdown()
