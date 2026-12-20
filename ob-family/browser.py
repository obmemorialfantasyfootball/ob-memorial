from pathlib import Path
import os,subprocess,json,sys
from playwright.sync_api import sync_playwright
base='https://fixture.invalid/'
folder=Path(sys.argv[1])
with sync_playwright() as tool:
 browser=tool.chromium.launch(executable_path=os.environ['CHROMIUM'],args=['--no-sandbox'])
 for width in (360,1366):
  with subprocess.Popen(['node','ob-family/test.mjs'],env=dict(os.environ,BRIDGE='yes'),stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True) as proc:
   season=proc.stdout.readline().strip()
   ctx=browser.new_context(viewport={'width':width,'height':830})
   errors=[];calls=[]
   def route(r):
    req=r.request
    if req.url.startswith(base):
     return r.fulfill(content_type='text/html',body=(folder/req.url.split('/')[-1]).read_bytes())
    key=req.url.split('?')[0].split('/')[-1]
    calls.append(key)
    data={'token':dict(access_token='fake',expires_in=3600),'get_admin_access':dict(authorized=True,role='owner'),'seasons':[dict(id=season,year=2026,name='Practice',status='draft')]}.get(key,[])
    if key in ['ob_family_owner','ob_family_form']:
     proc.stdin.write(json.dumps(dict(kind=key,data=req.post_data_json))+'\n');proc.stdin.flush()
     data=json.loads(proc.stdout.readline())
    elif 'family' in key or 'submit' in key or 'invite' in key:raise AssertionError(key)
    return r.fulfill(content_type='application/json',body=json.dumps(data),headers={'access-control-allow-origin':'*'})
   ctx.route('**/*',route)
   def visit(url):
    p=ctx.new_page();p.set_default_timeout(3500)
    p.on('dialog',lambda d:d.accept());p.on('pageerror',lambda e:errors.append(str(e)))
    p.goto(url);return p
   def submit(p):
    p.check('#confirm');p.click('#submit');p.locator('#receipt').wait_for()
   demo=visit(base+'family-practice.html')
   submit(demo)
   assert demo.locator('#familyBoard details p').count()==36 and not calls
   assert demo.evaluate('document.documentElement.scrollWidth<=innerWidth')
   demo.close()
   admin=visit(base+'family-admin.html')
   admin.fill('input[type=email]','owner@example.invalid');admin.fill('#signin input[type=password]','fixture');admin.click('#signin button')
   admin.click('nav button:text-is("Postseason")')
   admin.locator('#content select').first.select_option(season)
   admin.get_by_text('Private family draft · 4 participants',exact=True).click()
   def click(name):admin.get_by_role('button',name=name,exact=True).first.click()
   click('Review family draft')
   for i in range(4):admin.get_by_label('Pick '+str(i+1),exact=True).fill('Sample '+str(i+1))
   admin.get_by_label('Family deadline · Eastern time').fill('2097-01-01T12:00')
   click('Save private setup');click('Open saved family draft')
   links=[]
   for i in range(4):
    click('Create link')
    link=admin.get_by_label('Private link for Sample '+str(i+1)).input_value()
    links.append(link);p=visit(link)
    assert '#' not in p.url
    submit(p);assert p.locator('#familyBoard details').count()==0
    p.close()
   click('Review family draft');click('Review all 36 picks')
   click('Release to family only')
   admin.get_by_text('published ·',exact=False).first.wait_for()
   p=visit(links[0]);p.locator('#familyBoard details').first.wait_for()
   assert p.locator('#familyBoard details p').count()==36 and not errors,errors
   p.get_by_label('Combined score').fill('51')
   p.get_by_label('Winning margin').fill('52')
   p.get_by_text('Save prediction',exact=True).click()
   p.get_by_text('The margin cannot exceed the total.').wait_for()
   p.get_by_label('Winning margin').fill('3')
   p.get_by_text('Save prediction',exact=True).click()
   p.get_by_text('Prediction saved.').wait_for()
   again=visit(links[0]);again.get_by_text('Prediction saved.').wait_for()
   assert again.get_by_label('Combined score').count()==0
   click('Review family draft')
   admin.get_by_text('1 of 4 predictions received',exact=False).wait_for()
   assert not errors,errors
   ctx.close();proc.stdin.close()
   print(width,'offline practice, four private submissions, owner review, family-only release and prediction validation, save, reopen and count passed')
 browser.close()
