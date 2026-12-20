"""Stage and check the homepage locally, preserving all weekly markup."""
from pathlib import Path
import sys,os
from playwright.sync_api import sync_playwright
root=Path(sys.argv[1])
original=(root/'base.html').read_bytes()
anchor=b'<section id="winners"'
assert original.count(anchor)==1 and b'postseason/' not in original
card=b'''<section id="postseason" class="hero" aria-labelledby="playoff-title">
<h2 id="playoff-title">Postseason</h2>
<p>Practice ranking players before the draft. To submit your rankings, use your private invitation link.</p>
<div class="btns"><a class="btn" href="postseason/draft.html">Practice the draft</a><a class="btn alt" href="postseason/results.html">Postseason standings</a></div>
</section>
'''
candidate=original.replace(anchor,card+anchor)
assert candidate.replace(card,b'')==original
base='https://obmemorialfantasyfootball.github.io/ob-memorial/'
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ['CHROMIUM'],args=['--no-sandbox'])
 for width in [320,390,1366]:
  p=browser.new_page(viewport=dict(width=width,height=830))
  p.set_default_timeout(4000)
  def route(r):
   url=r.request.url
   if url==base:return r.fulfill(body=candidate,content_type='text/html')
   if url in (base+'postseason/draft.html',base+'postseason/results.html'):
    return r.fulfill(body=(root/url[len(base):]).read_bytes(),content_type='text/html')
   if url.endswith('/rpc/postseason_boards'):
    return r.fulfill(json=dict(year=None,years=[]),headers={'access-control-allow-origin':'*'})
   return r.abort()
  p.route('**/*',route)
  p.goto(base)
  assert p.locator('#current a[href^="https://form.jotform.com/"]').count()==1
  assert p.locator('#postseason a').evaluate_all('els=>els.every(e=>e.getBoundingClientRect().right<=innerWidth && e.getBoundingClientRect().left>=0)')
  for i in (0,1):
   p.locator('#postseason a').nth(i).click()
   if i==0:p.locator('#practiceDraft').wait_for()
   else:p.get_by_text('Postseason results will appear',exact=False).wait_for()
   p.get_by_role('link',name='Home',exact=True).first.click()
   assert p.url==base
  print(width,'weekly link, draft, standings and return links passed')
  p.close()
 browser.close()
(root/'index.html').write_bytes(candidate)
