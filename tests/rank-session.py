"""Serve only the bundled preview, with private invitation and receipt processing in a local Node fixture."""
import os,subprocess,json
from pathlib import Path
from playwright.sync_api import sync_playwright
staged=os.getenv('OB_POSTSEASON_BUILD')
origin='https://obmemorialfantasyfootball.github.io/'+('ob-memorial/postseason/' if staged else 'ob-admin-preview/')+'draft.html'
endpoint='https://tzjxlyllodwhuypzmmfa.supabase.co/functions/v1/ob-postseason-preferences'
doc=(Path(staged or 'testbundle/boards')/'draft.html').read_text()
with sync_playwright() as tool:
 browser=tool.chromium.launch(executable_path=os.environ['CHROMIUM'],args=['--no-sandbox'])
 for width,scenario in [(390,'duplicate'),(1366,'duplicate'),(360,'lost'),(1366,'offline'),(390,'normal')]:
  with subprocess.Popen(['node','tests/rank-session.mjs'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True) as proc:
   link=json.loads(proc.stdout.readline())['link']
   assert link.startswith(origin+'#season=')
   page=browser.new_page(viewport=dict(width=width,height=800),timezone_id='America/Los_Angeles')
   page.set_default_timeout(4500)
   errors=[];attempts=[];responses=[]
   page.on('pageerror',lambda e:errors.append(str(e)))
   page.on('dialog',lambda d:d.accept())
   def route(r):
    req=r.request
    if req.url==origin:return r.fulfill(content_type='text/html',body=doc)
    if req.url!=endpoint:return r.abort()
    assert not req.headers.get('referer')
    sending='preferences' in req.post_data_json
    if sending:
     attempts.append(1)
     if scenario=='offline' and len(attempts)==1:return r.abort()
    if not sending and scenario=='offline' and attempts and len(responses)==1:
     responses.append({});return r.abort()
    proc.stdin.write(req.post_data+'\n');proc.stdin.flush()
    resp=json.loads(proc.stdout.readline());responses.append(resp)
    if sending and scenario=='lost':return r.abort()
    r.fulfill(status=resp['status'],json=resp['body'],headers={'access-control-allow-origin':'*'})
   page.route('**/*',route)
   page.goto(link)
   page.wait_for_selector('#lists select')
   assert page.url==origin and 'Deadline:' in page.inner_text('#status')
   if scenario=='duplicate':
    other=browser.new_page(viewport=dict(width=width,height=800))
    other.route('**/*',route)
    other.on('dialog',lambda d:d.accept())
    other.goto(link)
    other.wait_for_selector('#lists select')
   if scenario in ('normal','offline','duplicate'):
    page.click('#findPlayer')
    page.get_by_role('searchbox').fill('WR player 39')
    page.locator('.matches>button').click()
    page.get_by_role('spinbutton').fill('1')
    page.get_by_role('button',name='Move player',exact=True).click()
   else:page.select_option('[aria-label="WR rank 1"]',index=39)
   page.select_option('[aria-label="Roster slot priorities rank 1"]',label="WR")
   assert page.locator('#draftReview li').count()==104
   assert 'WR player 39' in page.locator('#draftReview summary').nth(2).inner_text()
   page.check('#confirm');page.click('#submit')
   if scenario=='offline':
    page.wait_for_selector('#checkDraft')
    assert page.is_disabled('#submit')
    page.click('#checkDraft')
   if scenario=='offline':
    page.get_by_text('No submission was found.',exact=False).wait_for()
    assert not page.is_checked('#confirm') and page.is_disabled('#submit')
    assert 'WR player 39' in page.locator('[aria-label="WR rank 1"] option:checked').inner_text()
    page.check('#confirm');page.click('#submit')
   page.wait_for_selector('#receipt')
   code=page.inner_text('#confirmation')
   assert responses[-1]['submitted']==1 and code==responses[-1]['receipt'] and code in responses[-1]['mail']
   assert len(attempts)==(2 if scenario=='offline' else 1)
   if scenario=='duplicate':
    other.check('#confirm');other.click('#submit')
    other.get_by_text('Only the first submission counts.',exact=False).wait_for()
    assert other.inner_text('#confirmation')==code and other.is_hidden('#submit')
    assert responses[-2]['status']==503 and responses[-1]['submitted']==1 and len(attempts)==2
    other.close()
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
   pdf=page.pdf(format='Letter')
   printed=subprocess.check_output(['pdftotext','-','-'],input=pdf).decode()
   assert code in printed and '#season=' not in printed and 'WR player' not in printed
   page.goto(link)
   page.get_by_text('Rankings already received',exact=True).wait_for()
   assert code==page.inner_text('#confirmation') and not errors and responses[-1]['submitted']==1
   page.close();proc.stdin.close()
   print(width,scenario,'private link, 104 candidates, receipt, print, reopen passed')
 browser.close()
