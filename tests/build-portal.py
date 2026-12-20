"""Build the static admin client only. Supply ESBUILD or install esbuild."""
from pathlib import Path
import os,subprocess,hashlib,base64,sys
def digest(s):
 return "'sha256-"+base64.b64encode(hashlib.sha256(s.encode()).digest()).decode()+"'"
folder=Path('ob-admin')
js=subprocess.check_output([os.environ.get('ESBUILD','esbuild'),str(folder/'app.js'),'--bundle','--format=iife','--target=es2021','--minify','--charset=utf8']).decode().strip()
css=(folder/'styles.css').read_text().strip()
assert '</script' not in js.lower() and '</style' not in css.lower()
html=(folder/'index.html').read_text().replace('<script type="module" src="app.js"></script>',f'<script>{js}</script>').replace('<link rel="stylesheet" href="styles.css">',f'<style>{css}</style>').replace("default-src 'self';",f"default-src 'none'; script-src {digest(js)}; style-src {digest(css)};")
assert 'sb_secret_' not in html and 'service_role' not in html and 'sb_publishable_' in html
Path(sys.argv[1]).write_text(html)
# Optional companion for the isolated admin preview.
if len(sys.argv)>2:
 folder=Path('ob-public-entry')
 js=subprocess.check_output([os.environ.get('ESBUILD','esbuild'),str(folder/'results.js'),'--bundle','--format=iife','--target=es2021','--minify','--charset=utf8']).decode().strip()
 assert '</script' not in js.lower() and 'sb_secret_' not in js and 'service_role' not in js
 results=(folder/'results.html').read_text().replace('<link rel="stylesheet" href="styles.css">','<style>'+ Path('ob-public-entry/styles.css').read_text()+'</style>').replace('<script type="module" src="results.js"></script>',f'<script>{js}</script>').replace('href="./"','href="entry.html"')
 results=results.replace('<head>',f"""<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src {digest(js)}; style-src 'unsafe-inline'; connect-src https://tzjxlyllodwhuypzmmfa.supabase.co">""")
 Path(sys.argv[2]).write_text(results)
 Path(sys.argv[1]).write_text(html.replace('<p id="status"', '<p><a href="entry.html">Weekly entry</a> · <a href="draft.html">Draft</a> · <a href="results.html">View public standings</a></p><p id="status"'))
 # Keep the participant clients separate from admin code and server modules.
 dest=Path(sys.argv[1]).parent
 for directory,source,filename in [('ob-public-entry','app.js','entry.html'),('ob-postseason-draft','app.mjs','draft.html'),('ob-postseason-draft','super-bowl.mjs','super-bowl.html')]:
  folder=Path(directory)
  js=subprocess.check_output([os.environ.get('ESBUILD','esbuild'),str(folder/source),'--bundle','--format=iife','--target=es2021','--minify','--charset=utf8']).decode().strip()
  assert not any(k in js.lower() for k in ['</script','service_role','sb_secret_','admin_confirm_week_release'])
  page=(folder/(filename if filename=='super-bowl.html' else 'index.html')).read_text().replace(f'<script type="module" src="{source}"></script>',f'<script>{js}</script>')
  if filename=='draft.html':page=page.replace('../ob-public-entry/styles.css','styles.css')
  page=page.replace('<link rel="stylesheet" href="styles.css">','<style>'+Path('ob-public-entry/styles.css').read_text()+'</style>')
  policy=f"""<meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src {digest(js)}; style-src 'unsafe-inline'; connect-src https://tzjxlyllodwhuypzmmfa.supabase.co; form-action 'none'; base-uri 'none'">"""
  page=page.replace('<meta charset="utf-8">','<meta charset="utf-8">'+policy,1)
  (dest/filename).write_text(page)
 # Standalone simulation with no API, credentials or network permissions.
 folder=Path('ob-admin')
 js=subprocess.check_output([os.environ.get('ESBUILD','esbuild'),str(folder/'practice.mjs'),'--bundle','--format=iife','--target=es2021','--minify','--charset=utf8']).decode().strip()
 assert not any(x in js.lower() for x in ['</script','service_role','sb_secret_','sb_publishable_'])
 policy=f"""<meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'none'; script-src {digest(js)}; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">"""
 page=(folder/'practice.html').read_text().replace('<style>',policy+'<style>'+css).replace('</body>',f'<script>{js}</script></body>')
 (dest/'practice.html').write_text(page)
