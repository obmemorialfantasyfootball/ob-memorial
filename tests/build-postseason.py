"""Generate a participant-only folder locally. Does not publish or activate anything."""
from pathlib import Path
import hashlib,os,subprocess,tempfile,sys
dest=Path(sys.argv[1])
if dest.exists() and any(dest.iterdir()):raise SystemExit('Supply a new or empty output directory')
pages=('draft.html','results.html','super-bowl.html')
built={}
with tempfile.TemporaryDirectory() as temp:
 root=Path(temp)
 subprocess.run([sys.executable,'tests/build-portal.py',str(root/'index.html'),str(root/'results.html')],check=True)
 for page in pages:
  content=(root/page).read_text()
  if page!='super-bowl.html':
   assert '<body data-page=' in content
   content=content.replace('<body data-page=', '<body data-contest="postseason" data-page=',1)
  assert not any(x in content.lower() for x in ['service_role','sb_secret_','ob-admin-preview','admin_correct_postseason_yardage','administrator login','mailto:','jotform','practice-board.json'])
  assert 'Content-Security-Policy' in content and 'sha256-' in content
  built[page]=content
dest.mkdir(parents=True,exist_ok=True)
for name,content in built.items():
 (dest/name).write_text(content)
 print(name,hashlib.sha256(content.encode()).hexdigest())
