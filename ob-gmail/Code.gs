// Private standalone Apps Script. Do not deploy as a web app.
const OB_ACCOUNT = 'obmemorialfantasyfootball@gmail.com';
const OB_URL = 'https://tzjxlyllodwhuypzmmfa.supabase.co/functions/v1/ob-gmail-confirmations/';
function obIdentity_(){
  if(Session.getEffectiveUser().getEmail().toLowerCase()!==OB_ACCOUNT) throw Error('Use the OB Memorial Google account.');
  const token=ScriptApp.getIdentityToken();
  if(!token) throw Error('Authorize the OB script first.');
  return token;
}
// This initial check sends no mail. The client ID is public. Never log the token.
function checkSetup(){
  const token=obIdentity_();
  const info=JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(token.split('.')[1])).getDataAsString());
  console.log('Script client ID '+info.aud);
  console.log('Recipients remaining '+MailApp.getRemainingDailyQuota());
  const res=UrlFetchApp.fetch(OB_URL+'status',{followRedirects:false,muteHttpExceptions:true});
  if(res.getResponseCode()!==200)throw Error('Status unavailable');
  console.log('OB mode '+JSON.parse(res.getContentText()).mode);
}
function obPost_(action,payload){
  const response=UrlFetchApp.fetch(OB_URL+action,{
    method:'post',contentType:'application/json',headers:{Authorization:'Bearer '+obIdentity_()},
    payload:JSON.stringify(payload),followRedirects:false,muteHttpExceptions:true
  });
  if(response.getResponseCode()!==200)throw Error('OB '+action+' failed ('+response.getResponseCode()+')');
  return JSON.parse(response.getContentText());
}
function processConfirmations(){
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(100))return;
  try{
    const start=Date.now();
    const limit=Math.min(10,MailApp.getRemainingDailyQuota());
    for(let i=0;i<limit && Date.now()-start<45000;i++){
      if(MailApp.getRemainingDailyQuota()<1)break;
      const job=obPost_('claim',{});
      if(!job.id)break;
      if(!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(job.to) || !job.text || !job.subject)throw Error('Invalid job. Review interrupted emails.');
      let outcome='accepted';
      try{
        MailApp.sendEmail({to:job.to,subject:job.subject,body:job.text,name:'OB Memorial Fantasy Football'});
      }catch(e){outcome='uncertain'}
      const saved=obPost_('finish',{id:job.id,attempt:job.attempt,outcome});
      if(!saved.recorded || outcome!=='accepted')throw Error('Review interrupted emails before retrying.');
    }
  }finally{lock.releaseLock()}
}
function startConfirmations(){
  if(!obPost_('ready',{}).ready)throw Error('Delivery disabled.');
  if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='processConfirmations'))
    ScriptApp.newTrigger('processConfirmations').timeBased().everyMinutes(5).create();
}
function stopConfirmations(){
  for(const trigger of ScriptApp.getProjectTriggers())
    if(trigger.getHandlerFunction()==='processConfirmations')ScriptApp.deleteTrigger(trigger);
}
