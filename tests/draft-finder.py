from playwright.sync_api import sync_playwright
from pathlib import Path
import os
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ['CHROMIUM'],args=['--no-sandbox'])
 for width in (320,390,1366):
  page=browser.new_page(viewport={'width':width,'height':800})
  page.set_default_timeout(3000)
  errors=[];requests=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('request',lambda req:requests.append(req.url))
  page.goto(Path('testbundle/boards/draft.html').resolve().as_uri())
  page.click('#practiceDraft')
  ranks=lambda:page.locator('#lists select[aria-label^="WR rank"] option:checked').all_text_contents()
  before=ranks();assert len(before)==24
  page.check('#confirm')
  page.click('#findPlayer')
  search=page.get_by_role('searchbox')
  search.fill('nomatch123');assert 'No matches' in page.locator('#finder').inner_text()
  search.fill('MIN WR')
  assert page.locator('.matches>button').count()>0
  search.fill('jeffer')
  if width==390:page.screenshot(path='/tmp/obfinder.png')
  page.locator('.matches>button').filter(has_text='Justin Jefferson').click()
  num=page.get_by_role('spinbutton')
  num.fill('25');page.click('.matches form button:first-of-type')
  assert page.locator('dialog').is_visible() and before==ranks()
  num.fill('1');page.click('.matches form button:first-of-type')
  after=ranks()
  assert after[0].startswith('Justin Jefferson') and [x for x in before if x!=after[0]]==after[1:]
  assert not page.is_checked('#confirm') and page.is_disabled('#submit')
  assert 'First pick Justin Jefferson' in page.locator('#draftReview').inner_text()
  assert not page.locator('select[aria-label="WR rank 2"]').inner_text().count('Justin Jefferson')
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  if width==390:page.screenshot(path='/tmp/obrank.png')
  page.click('#findPlayer');search.fill('Justin Jefferson')
  page.locator('.matches>button').click();num.fill('24');page.click('.matches form button:first-of-type')
  assert ranks()[-1]==after[0]
  page.click('#undoMove');assert ranks()==after
  page.click('#undoMove');assert ranks()==before and page.is_disabled('#undoMove')
  page.click('#findPlayer');page.keyboard.press('Escape')
  assert not page.locator('dialog').is_visible()
  assert not errors and len(requests)==1,(errors,requests)
  print(width,'search, invalid rank, #1, #24, review, confirmation reset, two undos and Escape passed')
  page.close()
 browser.close()
