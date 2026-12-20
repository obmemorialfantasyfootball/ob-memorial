from pathlib import Path
import os,sys
from playwright.sync_api import sync_playwright
original=Path(sys.argv[1]).read_bytes()
anchor=b'<section id="rules" class="card"><h2>Official Rules</h2>\n'
css=b'#postseason-rules{margin-bottom:22px}#postseason-rules .rulesbody{padding:0 16px 10px}#postseason-rules li{margin-bottom:8px}#postseason-rules ol{padding-left:22px}#postseason-rules summary:focus-visible{outline:3px solid white;outline-offset:-5px}\n'
block=Path('tests/postseason-rules.html').read_bytes()
assert original.count(anchor)==1 and b'id="postseason-rules"' not in original
new=original.replace(anchor,anchor+block).replace(b'</style>',css+b'</style>',1)
assert new.replace(block,b'').replace(css,b'')==original
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ['CHROMIUM'],args=['--no-sandbox'])
 for width in (320,390,1366):
  p=browser.new_page(viewport=dict(width=width,height=800))
  p.route('**/*',lambda r:r.abort())
  p.set_content(new.decode())
  p.click('nav a[href="#rules"]')
  d=p.locator('#rules>h2 + details#postseason-rules')
  summary=d.locator('summary')
  body=d.locator('.rulesbody')
  assert body.is_hidden() and summary.is_visible()
  summary.click()
  assert body.is_visible() and body.locator('tbody tr').count()==3 and body.locator('ol').last.locator('li').count()==3
  assert d.evaluate('e=>e.scrollWidth<=e.clientWidth && e.getBoundingClientRect().right<=innerWidth')
  summary.press('Enter')
  assert body.is_hidden() and p.locator('#rules>.rulesbody').is_visible()
  print(width,'expand, fit, keyboard collapse, weekly rules passed')
  p.close()
 browser.close()
Path(sys.argv[2]).write_bytes(new)
