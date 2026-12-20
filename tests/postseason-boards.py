"""Use a public snapshot from draft-rollback.sql or the checked-in example."""
import os,json
from pathlib import Path
from playwright.sync_api import sync_playwright
data=json.loads(Path(os.getenv('OB_BOARD','tests/public-fixture.json')).read_text())
data.update(year=2025,years=[2025,2024])
url='https://preview.invalid/results.html'
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ['CHROMIUM'],args=['--no-sandbox'])
 for width in [360,1366]:
  page=browser.new_page(viewport={'width':width,'height':850})
  page.set_default_timeout(4000)
  errors=[];page.on('pageerror',lambda err:errors.append(str(err)))
  phase='empty'
  def mock(route):
   req=route.request
   if req.url.startswith(url):return route.fulfill(content_type='text/html',body=Path('testbundle/boards/results.html').read_text())
   assert req.method=='POST' and not req.headers.get('authorization')
   if req.url.endswith('/regular_boards'):return route.fulfill(json=dict(rows=[],years=[],year=None))
   assert req.url.endswith('/postseason_boards')
   year=req.post_data_json['p_year']
   if phase=='failure':return route.fulfill(status=503)
   r=dict(data)
   if phase=='empty':r=dict(year=None,years=[])
   if phase=='rosters' or year==2024:r.update(year=year or 2025,championship=None,games=None,standings=None)
   if phase=='interim':r.update(championship=None,games=data['games'][:1],standings=dict(data['standings'],approved_games=1))
   route.fulfill(json=r,headers={'access-control-allow-origin':'*'})
  page.route('**/*',mock)
  page.goto(url+'?view=postseason')
  wait=lambda text:page.get_by_text(text,exact=False).first.wait_for()
  wait('Postseason results will appear')
  def refresh(stage):
   global phase
   phase=stage;page.click('#refreshPlayoffs')
  refresh('rosters');wait('Rosters are published')
  page.select_option('#period','rosters')
  assert page.locator('details').count()==10 and page.locator('tbody tr').count()==90
  page.locator('summary').first.click()
  assert 'Defense' in page.locator('details').first.inner_text()
  page.select_option('#period','standings')
  refresh('interim');wait('1 of 13 games')
  assert page.locator('tbody tr').count()==10 and not page.locator('.winner').count()
  refresh('final');wait('2025 postseason champion')
  assert data['championship'][0]['participant_name'] in page.locator('.winner').inner_text()
  page.select_option('#period','games')
  assert page.locator('details').count()==13 and page.locator('tbody tr').count()==130
  page.locator('summary').last.click()
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  page.select_option('#year','2024');wait('Game scores will appear')
  assert not page.locator('table').count()
  page.select_option('#year','2025');wait('13 of 13 games')
  refresh('failure');wait('Results could not be loaded')
  assert not page.locator('table').count()
  phase='final';page.click('#retry');wait('2025 postseason champion')
  page.click('#regular');wait('No public results yet.')
  page.click('#postseason');wait('2025 postseason champion')
  assert not errors and page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  print(width,'empty, rosters, interim, championship, 13 games, year change, retry and switch passed')
  page.close()
 browser.close()
