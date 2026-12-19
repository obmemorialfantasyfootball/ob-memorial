const afc='BUF MIA NE NYJ BAL CIN CLE PIT HOU IND JAX TEN DEN KC LV LAC'.split(' ');
const nfc='DAL NYG PHI WAS CHI DET GB MIN ATL CAR NO TB ARI LAR SF SEA'.split(' ');
const aliases={JAC:'JAX',WSH:'WAS',LA:'LAR'};
export const teams=Object.freeze(Object.fromEntries([...afc.map(t=>[t,'AFC']),...nfc.map(t=>[t,'NFC'])]));
export function canonicalTeam(t){if(typeof t!=='string')throw Error('Invalid team');const k=t.trim().toUpperCase();const c=Object.hasOwn(aliases,k)?aliases[k]:k;if(!Object.hasOwn(teams,c))throw Error('Unknown NFL team');return c;}
