from pathlib import Path
s=Path('ob-family/rollback.sql').read_text()
base=s.split(" perform public.ob_family_owner(s,'publish');")[0]
base=base.replace("declare\n","declare\n c uuid;rs uuid;yards jsonb;\n",1).replace("2027,'Family","2025,'Family")
base=base.replace(' insert into ob_private.postseason_qualification_snapshots',""" c:=public.admin_create_contest(s,'regular','Synthetic rules');
 rs:=public.admin_create_official_rules(c);
 perform public.admin_approve_official_rules(rs);
 perform public.admin_activate_season(s);
 insert into ob_private.postseason_qualification_snapshots""")
print(base+s[s.index(' insert into ob_private.postseason_draft_policies'):s.index(' update ob_private.postseason_game_results')]+Path('ob-family/coverage.sql').read_text())
