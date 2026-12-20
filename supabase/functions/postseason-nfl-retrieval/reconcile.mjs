// Drive evidence is a cross-check only. Never derive player IDs from descriptions.
export function reconcile(summary, payload) {
  const drives=payload.drives?.previous;
  const events=[], issues=[], byId=new Map();
  const totals={[summary.home]:0,[summary.away]:0};
  const result=()=>({events,issues,totals,reconciled:issues.length===0});
  if(!Array.isArray(drives)||drives.length>100){
    issues.push('No reliable drive history');
    return result();
  }
  for(const drive of drives){
    if(!Array.isArray(drive?.plays)||drive.plays.length>200){
      issues.push('Invalid drive history');
      return result();
    }
    for(const d of drive.plays){
      if(d?.scoringPlay!==true)continue;
      if(byId.has(d.id))issues.push('Duplicate scoring drive play');
      byId.set(d.id,d);
    }
  }
  const types=new Map([['Passing Touchdown','touchdown'],['Rushing Touchdown','touchdown'],['Field Goal Good','field-goal'],['Safety','safety'],['Punt','touchdown'],['Kickoff Return Touchdown','touchdown'],['Interception Return Touchdown','touchdown'],['Punt Return Touchdown','touchdown']]);
  const scores=new Map(payload.scoringPlays.map(p=>[p.id,p]));
  for(const p of summary.plays){
    const d=byId.get(p.id), kind=types.get(p.type);
    byId.delete(p.id);
    const event={id:p.id,team:p.team,type:p.type,description:p.text,yards:null,points:null,conversion:null};
    events.push(event);
    if(!kind||!d||d.type?.text!==p.type||d.scoringType?.name!==kind){
      issues.push('Check event type and drive for '+p.id);continue;
    }
    const td=kind==='touchdown', fg=kind==='field-goal';
    const pat=d.pointAfterAttempt;
    if(td?(!pat||![0,1,2].includes(pat.value)):pat!=null){
      issues.push('Check conversion for '+p.id);continue;
    }
    if((td&&p.type!=='Punt')||fg){
      if(!Number.isInteger(d.statYardage)||d.statYardage<0||d.statYardage>(fg?100:99)){
        issues.push('Check distance for '+p.id);continue;
      }
      event.yards=d.statYardage;
    }
    const source=scores.get(p.id);
    if(source.homeScore!==d.homeScore||source.awayScore!==d.awayScore||
      !Number.isSafeInteger(d.homeScore)||!Number.isSafeInteger(d.awayScore)){
      issues.push('Conflicting drive and scoring records for '+p.id);continue;
    }
    // ESPN may describe the *attempted* value on a missed conversion.
    const delta=(p.team===summary.home?d.homeScore:d.awayScore)-totals[p.team];
    if(td&&delta!==6&&delta!==6+pat.value){
      issues.push('Ambiguous conversion for '+p.id);continue;
    }
    event.conversion=td?delta-6:null;
    event.points=td?6+event.conversion:fg?3:2;
    totals[p.team]+=event.points;
    if(d.homeScore!==totals[summary.home]||d.awayScore!==totals[summary.away])issues.push('Running score mismatch for '+p.id);
  }
  if(byId.size)issues.push('Unlisted scoring drive play');
  if(totals[summary.home]!==summary.home_score||totals[summary.away]!==summary.away_score)issues.push('NFL totals differ from final score');
  return result();
}
