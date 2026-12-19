// Only a short-lived PKCE verifier survives opening the mail in another tab.
// Access and refresh tokens are never stored or accepted from a URL fragment.
const key='ob-admin-recovery-v1';
const encode=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const landing=()=>location.origin+location.pathname;
export async function sendRecovery(email,request){
 const verifier=encode(crypto.getRandomValues(new Uint8Array(48)));
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier));
 localStorage.setItem(key,JSON.stringify({verifier,expires:Date.now()+3600000}));
 try{
  await request('/auth/v1/recover?redirect_to='+encodeURIComponent(landing()),{
    method:'POST',body:JSON.stringify({email,code_challenge:encode(new Uint8Array(digest)),code_challenge_method:'s256'}),
    signal:AbortSignal.timeout(15000),redirect:'error'
  });
 }catch(error){localStorage.removeItem(key);throw error}
}
export async function exchange(request){
 const url=new URL(location.href);
 const code=url.searchParams.get('code');
 history.replaceState(null,'',landing());
 if(!code||url.searchParams.has('error')||url.hash)throw Error('Invalid link');
 const saved=JSON.parse(localStorage.getItem(key)||'null');
 if(!saved||typeof saved.verifier!=='string'||!Number.isFinite(saved.expires)||Date.now()>saved.expires){
   localStorage.removeItem(key);throw Error('Recovery expired');
 }
 localStorage.removeItem(key);
 const auth=await request('/auth/v1/token?grant_type=pkce',{
   method:'POST',body:JSON.stringify({auth_code:code,code_verifier:saved.verifier}),
   signal:AbortSignal.timeout(15000),redirect:'error'
 });
 if(!auth?.access_token||!Number.isFinite(auth.expires_in)||auth.expires_in<=0)throw Error('Invalid session');
 return auth;
}
