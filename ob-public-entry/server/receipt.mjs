// Plain-text receipt, no HTML interpolation or provider-specific dependency.
export function buildReceipt({name,email,week,confirmation,picks,bonus}) {
 if (![name,email,week,confirmation].every(v=>typeof v==='string'&&v.trim()&&!/[\r\n]/.test(v)) || !Array.isArray(picks)||picks.length!==14||!Number.isInteger(bonus)||bonus<0||bonus>999) throw new Error('Invalid receipt data');
 const ordered=[...picks].sort((a,b)=>a.group-b.group);
 if(ordered.some((p,i)=>p.group!==i+1||typeof p.name!=='string'||!p.name.trim()||/[\r\n]/.test(p.name)))throw new Error('Invalid receipt selections');
 return {to:email,subject:'OB Memorial Fantasy Football — Entry confirmation',text:[`Hello ${name},`,'','Your entry has been received.',`Competition: ${week}`,`Confirmation: ${confirmation}`,'','Your selections:',...ordered.map(p=>`Group ${p.group}: ${p.name}`),'',`Combined score prediction: ${bonus}`,'','Keep this confirmation for your records.'].join('\n')};
}
