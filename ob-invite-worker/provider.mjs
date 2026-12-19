import {createResendSender} from './resend.mjs';
export function invitationSender(config){
 const send=createResendSender(config);
 return async ({idempotencyKey,...message})=>{
  if(typeof idempotencyKey!=='string'||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idempotencyKey))throw Error('Invalid delivery ID');
  const result=await send(message,{idempotencyKey:'postseason-invitation-'+idempotencyKey});
  if(result.outcome==='accepted')return {status:'accepted',id:result.providerId};
  if(['permanent','retryable'].includes(result.outcome))return {status:'failed'};
  return {status:'uncertain'};
 };
}
