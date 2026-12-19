import {previewGame} from './game-preview.mjs';
export function portalPreview({game,teams,roster,input}){
 if(game?.external_source!=='espn'||typeof game.external_game_id!=='string')throw Error('ESPN game identity required');
 const home=teams.find(t=>t.id===game.home_team_id)?.abbreviation,away=teams.find(t=>t.id===game.away_team_id)?.abbreviation;
 if(!home||!away)throw Error('Game teams unavailable');
 if(!Array.isArray(roster)||roster.length>200)throw Error('Invalid game roster');
 const mapped=roster.map(r=>{if(r.nfl_players?.external_source!=='espn')throw Error('Roster requires ESPN player identities');return {external_id:r.nfl_players.external_player_id,team:teams.find(t=>t.id===r.team_id)?.abbreviation};});
 if(typeof input!=='string'||new TextEncoder().encode(input).length>4194304)throw Error('Preview input too large or invalid');
 const {payload,evidence}=JSON.parse(input);
 return previewGame({payload,evidence,roster:mapped,expected:{external_game_id:game.external_game_id,home,away,kickoff_at:game.kickoff_at}});
}
