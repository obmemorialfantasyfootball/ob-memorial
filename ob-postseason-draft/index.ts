import {fromEnvironment} from './adapter.mjs';
Deno.serve(fromEnvironment((name:string)=>Deno.env.get(name)));
