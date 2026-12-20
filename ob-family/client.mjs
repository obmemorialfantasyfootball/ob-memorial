import {config} from '../ob-admin/config.js';
import {board,el} from './board.mjs';
export {invitation} from '../ob-postseason-draft/connection.mjs';
export const endpoint=config.url+'/rest/v1/rpc/ob_family_form';
async function request({season,token},entry){
 const res=await fetch(endpoint,{method:'POST',headers:{apikey:config.key,'Content-Type':'application/json'},body:JSON.stringify({s:season,secret:token,entry:entry??null}),credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
 const value=res.ok?await res.json():null;
 if(!value||!['open','submitted'].includes(value.status))throw Error('This family link is closed or unavailable. Ask the organizer for help.');
 document.querySelector('#familyName').textContent='Private family draft · '+value.label;
 if(value.status==='submitted'){
  const area=document.querySelector('#familyBoard');area.replaceChildren();
  if(value.board)board(area,value.board);
  else area.append(el('p','Reopen this link after the organizer releases the family rosters.'));
 }
 return value;
}
export function loadForm(_,credentials){return request(credentials)}
export async function submitRankings(_,credentials,entry){
 const result=await request(credentials,entry);
 if(!result.receipt)throw Error('Check submission status.');
 return result.receipt;
}
