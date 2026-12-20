"""Print the upload file array for the OB preview worker, from the repository root."""
import json
from pathlib import Path
src=Path('supabase/functions/ob-nfl-previews/index.ts').read_text()
files=[dict(name='index.ts',content=src.replace('../../../ob-admin/','./'))]
for name in ('espn','schedule','teams','load-team','espn-roster','players'):
 path=Path('ob-admin')/(name+'.mjs')
 files.append(dict(name=path.name,content=path.read_text()))
print(json.dumps(files))
