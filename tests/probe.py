import subprocess,concurrent.futures,re
base='https://tzjxlyllodwhuypzmmfa.supabase.co'
origin='https://obmemorialfantasyfootball.github.io'
key=re.search("key:'([^']+)'",open('ob-public-entry/config.js').read())[1]
def check(args):
 slug,method,site,expected=args
 r=subprocess.check_output(['curl','-sS','--max-time','25','-X',method,'-H','Origin: '+site,'-H','Content-Type: application/json','-d','{}','-i','-w','%{http_code}',base+'/functions/v1/'+slug]).decode()
 print(slug,method,r[-3:])
 assert int(r[-3:])==expected
 if expected==204:assert 'access-control-allow-origin: '+origin in r.lower()
with concurrent.futures.ThreadPoolExecutor(8) as pool:
 list(pool.map(check,[(s,m,o,e) for s in ['ob-weekly-entry','ob-postseason-preferences'] for m,o,e in [('POST',origin,503),('OPTIONS',origin,204),('POST','https://invalid.test',403)]]+[('postseason-nfl-retrieval','POST',origin,401)]))
r=subprocess.check_output(['curl','-fsS','--max-time','20','-H','apikey: '+key,'-H','Content-Type: application/json','-d','{}',base+'/rest/v1/rpc/get_open_contests'])
import json
assert isinstance(json.loads(r),list)
print('Open contests',len(json.loads(r)))
