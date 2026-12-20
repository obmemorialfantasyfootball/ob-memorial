from pathlib import Path
import os
from playwright.sync_api import sync_playwright
url='https://fixture.invalid/practice.html'
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ['CHROMIUM'],args=['--no-sandbox'])
 for width in (360,1366):
  page=browser.new_page(viewport={'width':width,'height':850})
  page.set_default_timeout(1900)
  errors=[];unexpected=[];cancel=[]
  def route(r):
   if r.request.url==url:return r.fulfill(content_type='text/html',body=Path('testbundle/boards/practice.html').read_text())
   unexpected.append(r.request.url);r.abort()
  page.route('**/*',route)
  page.on('dialog',lambda d:d.dismiss() if cancel and cancel.pop() else d.accept())
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(url)
  def click(label):
   try:page.get_by_role('button',name=label,exact=True).click()
   except Exception:
    print(errors,page.locator('body').inner_text()[-550:]);raise
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  def review(first,second):
   click(first);page.fill('[aria-label="Approval reason"]','Reviewed sample')
   click(second)
  page.select_option('#actions select','practice')
  click('Preview qualification for approval')
  click('Lock these 10 participants')
  assert 'enter a reason' in page.locator('#actions').inner_text()
  cancel.append(True)
  page.fill('[aria-label="Approval reason"]','Review complete')
  click('Lock these 10 participants')
  assert 'Step 1' in page.locator('#step').inner_text()
  click('Lock these 10 participants')
  click('Initialize postseason draft')
  page.fill('[name=reason]','Checked')
  click('Approve yardage policy')
  click('Simulate draft for approval')
  assert page.locator('details').count()==10 and page.locator('td').count()==360
  page.fill('[aria-label="Approval reason"]','Draft checked')
  click('Approve 90 reviewed picks')
  click('Create permanent drafted rosters')
  assert page.locator('details').count()==10 and page.locator('tbody tr').count()==90
  click('Publish permanent rosters')
  page.fill('input[type=number]','0');click('Check corrected yardage')
  assert 'Use 15' in page.locator('#warning').inner_text()
  click('Use 15 · Practice gamebook')
  assert '4.5 points' in page.locator('#actions').inner_text()
  click('Continue to publication')
  review('Preview standings for public update','Publish standings and game results')
  review('Preview final championship for publication','Publish final championship')
  assert 'Participant 6' in page.locator('.winner').inner_text()
  assert page.locator('tbody tr').count()==10
  click('Start over')
  assert page.locator('select').input_value()=='' and not errors and not unexpected,(errors,unexpected)
  page.goto('about:blank');page.goto(url+'#yardage')
  assert 'Step 7' in page.locator('#step').inner_text()
  click('Use 15 · Practice gamebook')
  assert '4.5 points' in page.locator('#actions').inner_text() and not errors and not unexpected
  print(width,'9 stages, guards, champion, reset, zero external requests passed')
  page.close()
 browser.close()
