import os,json,sys
from pathlib import Path
from playwright.sync_api import sync_playwright
folder=Path(sys.argv[1])
data=json.loads((folder/'report.json').read_text())
with sync_playwright() as tool:
 b=tool.chromium.launch(executable_path=os.environ['CHROMIUM'],args=['--no-sandbox'])
 for width in [360,1366]:
  p=b.new_page(viewport={'width':width,'height':850})
  p.set_default_timeout(4000)
  errors=[]
  p.on('pageerror',lambda e:errors.append(str(e)))
  def route(rt):
   u=rt.request.url
   if u=='https://fixture.invalid/':return rt.fulfill(body=(folder/'index.html').read_bytes(),content_type='text/html')
   key=u.split('?')[0].split('/')[-1]
   if key=='admin_weekly_score_preview':assert rt.request.post_data_json=={'p_year':2026,'p_week':15}
   val={'token':{'access_token':'sample','expires_in':3600},'get_admin_access':{'authorized':True,'role':'owner'},'admin_weekly_score_preview':data}.get(key,[])
   rt.fulfill(json=val,headers={'access-control-allow-origin':'*'})
  p.route('**/*',route);p.goto('https://fixture.invalid/')
  assert not p.locator('.score-sheet').count()
  p.fill('input[type=email]','owner@example.invalid');p.fill('#signin input[type=password]','fixture');p.click('#signin button')
  p.get_by_text('Week 15 player scores',exact=True).first.click()
  p.locator('.score-sheet').wait_for()
  assert p.locator('.score-groups section').count()==14
  assert p.locator('.score-groups a').count()==98
  assert '44 through 58' in p.locator('.bonus-review').inner_text()
  assert p.locator('#content').evaluate('e=>e.scrollWidth<=e.clientWidth')
  p.get_by_text('Hide zeros').click();assert p.locator('.score-groups a').count()==41
  p.locator('.sheet-tools input').fill('gibbs')
  assert p.locator('.score-groups strong').inner_text()=='28'
  p.get_by_text('Print or save PDF').click()
  assert p.locator('.score-groups a').count()==98 and not errors,errors
  if width==1366:p.pdf(path=str(folder/'scores.pdf'),format='Letter',margin=dict(top='0.4in',bottom='0.4in',left='0.45in',right='0.45in'))
  print(width,'passed')
  p.close()
 b.close()
