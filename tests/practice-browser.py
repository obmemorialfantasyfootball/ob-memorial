from playwright.sync_api import sync_playwright
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
import os,threading,subprocess
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),Quiet)
threading.Thread(target=server.serve_forever,daemon=True).start()
base='http://127.0.0.1:%d/testbundle/boards/'%server.server_port
with sync_playwright() as tool:
 b=tool.chromium.launch(executable_path=os.environ.get('CHROMIUM'),args=['--no-sandbox'])
 p=b.new_page(viewport={'width':360,'height':810})
 p.set_default_timeout(5000)
 urls=[]
 def offline(route):
  urls.append(route.request.url)
  route.abort()
 p.route('https://**/*',offline)
 p.goto(base+'entry.html')
 p.click('#practice')
 for sel in p.locator('#groups select').all():sel.select_option(index=1)
 p.fill('#prediction','42')
 p.click('#entry button');p.click('#send')
 p.wait_for_selector('#receipt')
 pdf=p.pdf(format='Letter')
 result=subprocess.run(['pdftotext','-','-'],input=pdf,capture_output=True,check=True).stdout.decode()
 assert 'PRACTICE ONLY' in result and 'Group 14' in result and 'Joe Burrow' in result and result.count('\f')==1
 assert p.locator('nav [aria-current]').inner_text()=='Weekly entry'
 p.click('nav a[href="draft.html"]')
 assert p.locator('nav [aria-current]').inner_text()=='Draft'
 p.click('#practiceDraft')
 assert p.locator('#lists select').count()==107
 p.select_option('#position',label='WR')
 assert p.evaluate("document.activeElement.getAttribute('aria-label')")=='WR rank 1'
 p.select_option('#position',label='Final review')
 assert p.evaluate('document.activeElement.id')=='confirm'
 assert len(urls)==1 and urls[0].endswith('/get_open_contests')
 print('Offline practice, 107 rank menus, one-page practice receipt, no submissions passed')
 p.click('nav a[href="results.html"]')
 assert p.locator('nav [aria-current]').inner_text()=='Standings'
 p.click('nav a[href="entry.html"]')
 p.wait_for_selector('#practice')
 print('Three-page navigation, draft shortcuts and keyboard focus passed')
 b.close()
