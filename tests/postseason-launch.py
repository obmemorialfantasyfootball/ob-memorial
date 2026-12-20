"""Exercise the participant-only candidate with intercepted requests. No live submission."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,json,sys,uuid,secrets
folder=Path(sys.argv[1])
base='https://obmemorialfantasyfootball.github.io/ob-memorial/postseason/'
pages={'draft.html','results.html','super-bowl.html'}
assert {p.name for p in folder.iterdir()}==pages
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ['CHROMIUM'],args=['--no-sandbox'])
 for width in (360,1366):
  page=browser.new_page(viewport={'width':width,'height':810})
  page.set_default_timeout(3500)
  errors=[];requests=[];released=False
  season=str(uuid.uuid4());token=secrets.token_hex(32);predictions=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  def intercept(rt):
   url=rt.request.url
   if url.startswith(base) and url[len(base):] in pages:
    return rt.fulfill(content_type='text/html',body=(folder/url[len(base):]).read_text())
   if url.endswith('/functions/v1/ob-super-bowl'):
    payload=rt.request.post_data_json
    assert payload.pop('season')==season and payload.pop('token')==token
    if payload:
     assert not predictions and payload==dict(total=51,margin=3)
     predictions.append(payload)
     reply=dict(status='saved')
    else:reply=dict(status='submitted' if predictions else 'open',home='DET',away='BUF',kickoff='2097-02-10T23:30:00Z')
    return rt.fulfill(json=reply,headers={'access-control-allow-origin':'*'})
   requests.append(url)
   if url.endswith('/rest/v1/rpc/postseason_boards'):
    data=json.loads(Path('ob-admin/practice-board.json').read_text()) if released else dict(year=None,years=[])
    return rt.fulfill(json=data,headers={'access-control-allow-origin':'*'})
   return rt.abort()
  page.route('**/*',intercept)
  page.goto(base+'results.html')
  page.get_by_text('Postseason results will appear',exact=False).wait_for()
  assert page.locator('nav a').all_text_contents()==['Home','Standings','Draft']
  assert page.locator('nav a').first.evaluate('a=>a.href')==base.removesuffix('postseason/')
  assert not page.locator('#regular').is_visible() and 'Preview' not in page.locator('.hero').inner_text()
  released=True;page.click('#refreshPlayoffs')
  page.get_by_text('2025 postseason champion',exact=True).wait_for()
  page.select_option('#period','rosters')
  assert page.locator('details').count()==10 and page.locator('tbody tr').count()==90
  page.click('nav a[href="draft.html"]')
  assert 'Preview' not in page.locator('.hero').inner_text()
  page.click('#practiceDraft');page.click('#findPlayer');page.get_by_role('searchbox').fill('Burrow')
  assert page.locator('.matches>button').count()==1
  page.keyboard.press('Escape')
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  page.goto(base+'super-bowl.html')
  page.get_by_text('Unable to confirm your status',exact=False).wait_for()
  assert page.locator('form').is_hidden()
  link=base+'super-bowl.html#season='+season+'&token='+token
  page.goto('about:blank');page.goto(link)
  page.get_by_text('BUF vs. DET').wait_for()
  assert '#' not in page.url
  page.fill('[name=total]','51');page.fill('[name=margin]','3')
  page.on('dialog',lambda d:d.accept());page.click('button')
  page.get_by_text('Predictions saved.',exact=False).wait_for()
  page.goto('about:blank');page.goto(link)
  page.get_by_text('already on file',exact=False).wait_for()
  assert len(predictions)==1 and page.locator('form').is_hidden()
  assert len(requests)==2 and all(u.endswith('/rpc/postseason_boards') for u in requests) and not errors,(requests,errors)
  print(width,'unpublished and published boards, 90 picks, home link, practice search, private prediction and replay passed')
  page.close()
 browser.close()
