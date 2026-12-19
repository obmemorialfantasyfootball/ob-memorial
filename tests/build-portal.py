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
