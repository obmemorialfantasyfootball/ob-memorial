import {fromEnvironment} from './adapter.mjs';
// The development deployment remains closed even if a previous config exists.
const origin='https://obmemorialfantasyfootball.github.io';
Deno.serve(fromEnvironment((name:string)=>name==='ENTRY_ORIGIN'?origin:
  name==='ENTRY_ENABLED'&&Deno.env.get('OB_WEEKLY_ACTIVATED')!=='true'?'false':Deno.env.get(name)));
