from pathlib import Path
import re,json
files={}
def collect(name):
    if name in files:return
    directory=Path('supabase/functions/postseason-nfl-retrieval')
    files[name]=(directory/name).read_text()
    for child in re.findall(r"""from ['"]\./([\w-]+\.mjs)['"]""",files[name]):collect(child)
collect('index.ts')
print(json.dumps([dict(name=k,content=v) for k,v in files.items()]))
