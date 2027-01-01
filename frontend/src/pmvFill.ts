/*
 * The "Fill p=mv shares" bookmark. It runs on the smallcase Manage page, only types share
 * counts, and never clicks a button there. It is kept as text so the production build
 * cannot rewrite it: a bookmark has to work with no other code around it.
 */
export const pmvFillSource = String.raw`function pmvFill(){
 document.getElementById('pmv-fill')?.remove();
 if(!/(^|\.)smallcase\.com$/.test(location.hostname)&&!document.documentElement.dataset.pmvPractice){alert('Open the Manage page of your p=mv smallcase first, then click this bookmark.');return}
 const mk=(t,css,txt)=>{const e=document.createElement(t);e.style.cssText=css;if(txt!=null)e.textContent=txt;return e};
 const box=mk('div','position:fixed;right:20px;bottom:20px;width:340px;max-width:calc(100vw - 40px);max-height:80vh;overflow:auto;background:#fff;color:#13191c;border:1px solid #cfd6d8;border-radius:10px;box-shadow:0 10px 40px #0004;padding:16px;z-index:2147483647;font:14px/1.5 system-ui,sans-serif;text-align:left');
 box.id='pmv-fill';document.body.append(box);
 const btn=(t,main)=>mk('button','border:1px solid '+(main?'#0b7468':'#cfd6d8')+';background:'+(main?'#0b7468':'#fff')+';color:'+(main?'#fff':'#13191c')+';border-radius:7px;padding:8px 14px;font:600 14px system-ui,sans-serif;cursor:pointer;margin:10px 8px 0 0',t);
 const show=(...n)=>{const c=btn('Close');c.onclick=()=>box.remove();box.replaceChildren(mk('div','font-weight:650;margin-bottom:6px','p=mv: fill shares'),...n,c)};
 const p=t=>mk('p','margin:0 0 8px',t);
 const num=i=>/^\d+$/.test(i.value.trim());
 const scan=()=>{const ins=[...document.querySelectorAll('input')].filter(i=>!box.contains(i)&&i.type!=='checkbox'&&i.type!=='radio'&&i.getClientRects().length&&num(i)),rows=[];let unread=0;
  for(const i of ins){let n=i.parentElement,s=[];
   while(n&&n!==document.body&&ins.filter(x=>n.contains(x)).length===1){s=[...new Set([...n.querySelectorAll('*')].filter(e=>!e.children.length).map(e=>e.textContent.trim()).filter(t=>/^(?=.*[A-Z])[A-Z0-9][A-Z0-9&-]{1,19}$/.test(t)))];if(s.length)break;n=n.parentElement}
   if(s.length===1)rows.push({sym:s[0],input:i,now:+i.value});else unread++}
  return{rows,unread}};
 const dup=rows=>[...new Set(rows.map(r=>r.sym).filter((s,i,a)=>a.indexOf(s)!==i))];
 const parse=t=>{const l=t.trim().split(/\r?\n/),d=/^p=mv (\d{4}-\d\d-\d\d)$/.exec(l.shift()?.trim()||'');if(!d||!l.length)return null;const m=new Map();for(const x of l){const a=/^([A-Z0-9&-]+)\s+([1-9]\d*)$/.exec(x.trim());if(!a||m.has(a[1]))return null;m.set(a[1],+a[2])}return{date:d[1],m}};
 const ask=note=>{const a=mk('textarea','width:100%;height:110px;box-sizing:border-box;border:1px solid #cfd6d8;border-radius:7px;padding:8px;font:13px ui-monospace,monospace;background:#fff;color:#13191c'),b=btn('Check list',true);a.setAttribute('aria-label','Paste the copied list');b.onclick=()=>{const d=parse(a.value);d?preview(d):ask('That is not a p=mv list. Copy it again from your website, then paste it here.')};show(p(note),a,b);a.focus()};
 const preview=d=>{const{rows,unread}=scan(),on=new Set(rows.map(r=>r.sym)),miss=[...d.m.keys()].filter(s=>!on.has(s));
  if(!rows.length)return show(p('No share boxes could be read on this page, so nothing was changed. Use the checklist on your website instead.'));
  if(unread)return show(p(unread+' share '+(unread===1?'box':'boxes')+' could not be matched to a stock, so nothing was changed. Use the checklist on your website instead.'));
  if(miss.length===d.m.size)return show(p('None of the stocks in your list are on this page, so nothing was changed. Check that this is your p=mv smallcase.'));
  const twice=dup(rows);if(twice.length)return show(p(twice.join(', ')+' is on this page more than once, so nothing was changed. Use the checklist on your website instead.'));
  const ch=rows.map(r=>({...r,to:d.m.get(r.sym)||0})).filter(r=>r.to!==r.now),out=[];
  const n=new Date(),today=n.getFullYear()+'-'+String(n.getMonth()+1).padStart(2,'0')+'-'+String(n.getDate()).padStart(2,'0');
  if(d.date!==today)out.push(mk('p','margin:0 0 8px;color:#a33','This list is for '+d.date+', not today.'));
  if(miss.length)out.push(mk('p','margin:0 0 8px;color:#a33','Still to add with Add stocks: '+miss.join(', ')+'. Add them, then click the bookmark again.'));
  if(!ch.length)return show(...out,p(miss.length?'The stocks already on the page match your list.':'Everything matches your list. You can review the orders.'));
  const t=mk('div','border-top:1px solid #e2e6e7;margin-top:6px');ch.forEach(r=>{const l=mk('div','display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px solid #e2e6e7');l.append(mk('span','',r.sym),mk('b','font-weight:600;color:'+(r.to?'#13191c':'#bf2c39'),r.now+' → '+r.to));t.append(l)});
  const b=btn('Fill '+ch.length+(ch.length===1?' box':' boxes'),true);b.onclick=()=>fill(ch,d);show(...out,p('These share counts will change:'),t,b)};
 const fill=async(ch,d)=>{const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
  for(const r of ch){if(!box.isConnected)return;const same=scan().rows.filter(x=>x.sym===r.sym);if(same.length!==1)continue;const i=same[0].input;i.focus();set.call(i,String(r.to));i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}));i.blur();await new Promise(q=>setTimeout(q,40))}
  await new Promise(q=>setTimeout(q,500));if(!box.isConnected)return;
  const end=scan(),twice=dup(end.rows),now=new Map(end.rows.map(r=>[r.sym,r.now])),bad=end.rows.filter(r=>r.now!==(d.m.get(r.sym)||0)).map(r=>r.sym),miss=[...d.m.keys()].filter(s=>!now.has(s)),out=[];
  out.push(p(ch.filter(r=>!twice.includes(r.sym)&&(now.get(r.sym)??0)===r.to).length+' of '+ch.length+' share counts filled. Nothing has been ordered.'));
  if(bad.length)out.push(mk('p','margin:0 0 8px;color:#a33','Set these yourself: '+bad.map(s=>s+' to '+(d.m.get(s)||0)).join(', ')+'.'));
  if(miss.length)out.push(mk('p','margin:0 0 8px;color:#a33','Still to add: '+miss.join(', ')+'. Add them, then click the bookmark again.'));
  if(twice.length)out.push(mk('p','margin:0 0 8px;color:#a33','On this page more than once: '+twice.join(', ')+'. Check these yourself.'));
  if(end.unread)out.push(mk('p','margin:0 0 8px;color:#a33',end.unread+' share '+(end.unread===1?'box':'boxes')+' could not be read. Check every number yourself.'));
  if(!bad.length&&!miss.length&&!twice.length&&!end.unread)out.push(p('Check the numbers, then choose Review orders yourself.'));show(...out)};
 const start=t=>{const d=parse(t||'');d?preview(d):ask('Paste the list you copied from your website.')};
 show(p('Reading the copied list. Allow clipboard access if your browser asks.'));
 let done=false;const once=t=>{if(!done&&box.isConnected){done=true;start(t)}};
 try{navigator.clipboard.readText().then(once,()=>once(''))}catch{once('')}
 setTimeout(()=>once(''),6000)}`;

export const bookmarkHref = `javascript:(${encodeURIComponent(pmvFillSource)})()`;
