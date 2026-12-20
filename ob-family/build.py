from pathlib import Path
import os,subprocess,sys,tempfile,shutil,base64,hashlib
dest=Path(sys.argv[1]).resolve()
dest.mkdir(exist_ok=True,parents=True)
def digest(s):return "'sha256-"+base64.b64encode(hashlib.sha256(s.encode()).digest()).decode()+"'"
with tempfile.TemporaryDirectory() as tmp:
 root=Path(tmp)
 for d in ['ob-admin','ob-postseason-draft','ob-public-entry','ob-family','tests','supabase']:shutil.copytree(d,root/d)
 admin=root/'ob-admin/postseason.mjs'
 admin.write_text("import {family} from '../ob-family/owner.mjs';\n"+admin.read_text().replace("if(access.role==='owner')guide(panel);","if(access.role==='owner'){guide(panel);family({panel,season,authorize,current,rpc})}"))
 subprocess.run([sys.executable,'tests/build-portal.py',str(dest/'family-admin.html')],cwd=root,check=True)
 draft=root/'ob-postseason-draft'
 for demo in (True,False):
  app=Path('ob-postseason-draft/app.mjs').read_text()
  module='../ob-family/'+('demo' if demo else 'client')+'.mjs'
  app=app.replace("import '../ob-public-entry/participant.mjs';",'').replace('./connection.mjs',module).replace('./config.mjs',module)
  app=app[:app.index('if(!practice&&!location.hash)')]+app[app.index('let credential;'):]
  if demo:
   app=app.replace("deadline(form.deadline)","'No emails or entries. Reload to start over.'").replace("Submit your final rankings? They cannot currently be changed.","Run this four-person practice draft?")
  (draft/'family.mjs').write_text(app)
  js=subprocess.check_output([os.environ.get('ESBUILD','esbuild'),str(draft/'family.mjs'),'--bundle','--format=iife','--target=es2021','--minify','--charset=utf8']).decode().strip()
  if demo:js=js.replace('Preferences saved.','Practice complete')
  assert 'ob-postseason-preferences' not in js and 'service_role' not in js
  css=Path('ob-public-entry/styles.css').read_text()+' details{padding:12px;border-bottom:1px solid #ddd}summary{cursor:pointer;font-weight:bold}#familyName{font-size:1.65rem}'
  connect="'none'" if demo else 'https://tzjxlyllodwhuypzmmfa.supabase.co'
  policy=f"""<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src {digest(js)}; style-src {digest(css)}; connect-src {connect}; form-action 'none'; base-uri 'none'">"""
  html=(draft/'index.html').read_text().replace('<link rel="stylesheet" href="../ob-public-entry/styles.css">',policy+'<style>'+css+'</style>').replace('OB Memorial | Private draft','OB Memorial | Family draft').replace('<main>','<main><h1 id="familyName">Family draft'+(' · Practice' if demo else ' · Private')+'</h1>').replace('Private invitations open your personal rankings.','Four participants · Nine rounds · Separate from the official contest.').replace('OB Memorial · Postseason draft','OB Memorial · Family draft')
  if demo:
   html=html.replace('Submit final rankings','Run practice draft')
   html=html[:html.index('<p>OB Memorial · Family draft')]+"""<h2>Practice complete</h2><strong id="confirmation"></strong><p>Nothing was submitted.</p><button id="printDraft">Print sample</button>"""+html[html.index('</section></main>'):]
  html=html.replace('</main>','<div id="familyBoard"></div></main>').replace('<script type="module" src="app.mjs"></script>',f'<script>{js}</script>')
  (dest/('family-practice.html' if demo else 'family.html')).write_text(html)
