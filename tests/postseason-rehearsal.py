"""Emit a single rollback transaction, or independently audit its returned public board."""
from pathlib import Path
import json,sys
from collections import Counter

def scenario():
 s=Path(__file__).with_name('super-bowl-rollback.sql').read_text()
 def sub(a,b):
  nonlocal s
  assert s.count(a)==1,a
  s=s.replace(a,b)
 def span(a,b,replacement):
  nonlocal s
  start=s.index(a)
  s=s[:start]+replacement+s[s.index(b,start):]
 span('-- Derived','begin;',"""-- Synthetic ten-entry rehearsal. Run as one transaction only.
-- Clock changes, test invitations, submissions and publications roll back together.
""")
 span(' insert into ob_private.postseason_draft_config',' foreach pos',""" perform public.admin_initialize_postseason_draft(s);
 select array_agg(id order by abbreviation) into teams from public.nfl_teams;
 perform public.admin_approve_postseason_teams(s,teams[1:14]);
""")
 sub("then raise exception 'Bad invitation';end if;", """then raise exception 'Bad invitation';end if;
  perform public.finish_postseason_invitation((j->>'delivery_id')::uuid,'accepted','synthetic-only');""")
 span('rollback to group_test;', 'set local role service_role;\ndo $$\ndeclare s uuid:=current_setting(\'ob_test.season\')::uuid; h text; f jsonb; prefs jsonb; receipt uuid;', '')
 sub("order by x->>'id') ids", "order by md5(concat(i,'/',x->>'name','/',x->>'team'))) ids")
 sub("case when i=1 then 'uncertain' else 'accepted' end","'accepted'")
 span("='accepted')<>9 or"," then raise exception 'Wrong receipt outcomes'", "='accepted')<>10")
 sub('select id,home_team_id from public.nfl_games','select id,home_team_id,away_team_id from public.nfl_games')
 sub('for k in 1..5 loop','for k in 1..10 loop')
 sub('    if k=5 then exit;end if;','')
 sub('case when k=1 then 4 else 3 end,case when k=2 then 3 else 2 end','41+2*k,1+2*(k%4)')
 sub("if public.sb_prediction(s,lpad('5',64,'a'),1,1)->>'status' is distinct from 'closed' then raise exception 'Late submission';end if;", """j:=public.owner_sb_links(s);
   if j->>'state' is distinct from 'closed' or (select count(*) from jsonb_array_elements(j->'people') x where x->>'state'='Submitted')<>10 then raise exception 'Kickoff check';end if;""")
 sub("  perform public.admin_import_reviewed_postseason_scoring(s,match.id,'fixture',2,0,yards,events,'Synthetic review');","""  if n>1 then
   -- 12-6 with no successful conversions. For the title game, 3 TDs each plus PATs and 2 vs 1 field goals.
   with sides(team,home) as (values(match.home_team_id,true),(match.away_team_id,false)),
   plays as (
    select team,'rushing_td' kind,'RB' pos,12 distance,idx from sides
     cross join lateral generate_series(1,case when n=13 then 3 when home then 2 else 1 end) idx
    union all select team,'extra_point','K',null,idx from sides cross join generate_series(1,3) idx where n=13
    union all select team,'field_goal','K',37,idx from sides cross join lateral generate_series(1,case when home then 2 else 1 end) idx where n=13
   )
   select jsonb_agg(jsonb_build_object('external_id',concat(team,kind,idx),'event_type',kind,'distance_yards',distance,'team_id',team,'player_id',
    (select p.id from public.nfl_game_rosters r join public.nfl_players p on p.id=r.player_id where r.game_id=match.id and r.team_id=team and p.position=pos order by length(p.name),p.name limit 1)))
   into events from plays;
   select jsonb_agg(jsonb_build_object('player_id',p.id,'passing',case when position='QB' then 208+n else 0 end,'rushing',case when position='RB' then 69+n else 0 end,'receiving',case when position in ('WR','TE') then 41+n else 0 end)) into yards from public.nfl_game_rosters r join public.nfl_players p on p.id=r.player_id where r.game_id=match.id;
  end if;
  perform public.admin_import_reviewed_postseason_scoring(s,match.id,'fixture',case n when 1 then 2 when 13 then 27 else 12 end,case n when 1 then 0 when 13 then 24 else 6 end,yards,events,'Synthetic review');""")
 span(" end loop;\n update ob_private.postseason_game_results", " begin\n  perform public.admin_publish_postseason_championship(s,j,'Stale", """  if n in (6,10,12) then
   j:=public.admin_preview_postseason_standings(s);
   perform public.admin_publish_postseason_standings(s,j,'Round release');
   if jsonb_array_length(public.postseason_boards(2025)->'games') is distinct from n or public.postseason_boards(2025)->>'championship' is not null then raise exception 'Bad round release';end if;
  end if;
 end loop;
 j:=public.admin_preview_postseason_standings(s);
""")
 span("select 'Ten-way tie","rollback;", "select public.postseason_boards(2025) board;\n")
 assert s.rstrip().endswith('rollback;') and 'commit;' not in s.lower()
 return s
if len(sys.argv)==1: print(scenario())

def audit(board):
 # Compute directly from the synthetic box scores and published draft in twentieths.
 from decimal import Decimal
 def verify(points,units):
  assert Decimal(str(points))*20==units,(points,units)
 rosters={r['participant_name']:r['picks'] for r in board['rosters']}
 assert len(board['rosters'])==10 and set(rosters)=={'Participant '+str(i) for i in range(1,11)}
 assert len({p['player_name'] or p['team'] for picks in rosters.values() for p in picks})==90
 for picks in rosters.values():
  assert sorted(p['round'] for p in picks)==list(range(1,10))
  assert Counter(p['position'] for p in picks)==dict(QB=1,RB=2,WR=3,TE=1,K=1,DST=1)
 games=sorted(board['games'],key=lambda g:g['kickoff'])
 assert [g['round'] for g in games]==['wild_card']*6+['divisional']*4+['conference']*2+['super_bowl']
 def points(p):
  pos,team,name=p['position'],p['team'],p['player_name']
  home=team==g['home_team']
  if not home and team!=g['away_team']:return 0
  if n==1:
   if pos=='DST':return 300 if home else 0
   if pos=='K':return 0
   return 90 if name=='Sample QB1' else 60
  if pos=='QB':return 208+n
  if pos in ('WR','TE'):return 2*(41+n)
  if pos=='RB':
   tds=(3 if n==13 else 2 if home else 1) if int(name[9:])<=14 else 0
   return 2*(69+n)+200*tds
  if n==13 and pos=='K':return 20*(3+(12 if home else 6))
  return 0
 totals=dict.fromkeys(rosters,0)
 for n,g in enumerate(games,1):
  assert (g['home_score'],g['away_score'])==({1:(2,0),13:(27,24)}.get(n,(12,6)))
  assert len(g['participants'])==10 and {x['participant_name'] for x in g['participants']}==set(rosters)
  for x in g['participants']:
   who=x['participant_name']
   value=sum(map(points,rosters[who]))
   verify(x['points'],value)
   totals[who]+=value
 def key(who):
  seed=int(who.split()[-1])
  return -totals[who],abs(41+2*seed-51),abs(1+2*(seed%4)-3),seed
 order=sorted(totals,key=key)
 for rows,rank in [(board['standings']['standings'],'rank'),(board['championship'],'provisional_rank')]:
  assert len(rows)==10
  for place,r in enumerate(rows,1):
   who=r['participant_name']
   assert r[rank]==place and who==order[place-1]
   verify(r['total'],totals[who])
 print('90 picks, 130 game scores, 10 totals and both published orders agree')
 print([(w,totals[w]/20) for w in order])
if len(sys.argv)==2:audit(json.loads(Path(sys.argv[1]).read_text()))
