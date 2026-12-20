"""Stage a reviewed OB public index snapshot. Keep generated SQL out of Git."""
from pathlib import Path
import sys,hashlib,re,html,json,base64
raw=Path(sys.argv[1]).read_bytes()
source=raw.decode()
blob=hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest()
def section(name):
 return source.split('<section id="'+name+'"',1)[1].split('</section>',1)[0]
def rows(text):
 result=[]
 for tr in re.findall('<tr>(.*?)</tr>',text,re.S):
  cells=[html.unescape(re.sub('<[^>]*>','',td)).strip() for td in re.findall('<td[^>]*>(.*?)</td>',tr,re.S)]
  if not cells:continue
  if len(cells)!=3 or not cells[2].isdigit() or not cells[1]:raise ValueError('Unexpected row')
  result.append(dict(person=cells[1],score=int(cells[2])))
 if not result or len(set(r['person'] for r in result))!=len(result):raise ValueError('Missing or repeated participant')
 return result
def encode(data):
 return base64.b64encode(json.dumps(data).encode()).decode()
n=int(re.search(r'Through Week (\d+)',section('standings'))[1])
totals=rows(section('standings'))
scores=[]
weeks=re.findall(r'<details[^>]*><summary>Week (\d+) - [^<]*?(\d{4})</summary>(.*?)</details>',section('results'),re.S)
if [int(k) for k,_,_ in weeks]!=list(range(1,n+1)) or len(set(y for _,y,_ in weeks))!=1:raise ValueError('Check calendar')
for k,year,table in weeks:scores.extend(dict(r,week=int(k)) for r in rows(table))
print(f"""begin;
do $$
declare s uuid;
begin
 select id into strict s from public.seasons where year={int(year)};
 insert into ob_private.legacy_score_sources(season_id,through_week,source_blob) values(s,{n},'{blob}');
 insert into ob_private.legacy_week_scores select s,{n},week,person,score from jsonb_to_recordset(convert_from(decode('{encode(scores)}','base64'),'UTF8')::jsonb) x(week int,person text,score int);
 insert into ob_private.legacy_totals select s,{n},person,score from jsonb_to_recordset(convert_from(decode('{encode(totals)}','base64'),'UTF8')::jsonb) x(person text,score int);
end $$;
commit;""")
