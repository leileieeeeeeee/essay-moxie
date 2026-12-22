import test from 'node:test';
import assert from 'node:assert/strict';
import {createSyncClient,AUTH_KEY} from '../lib/sync.js';
const NOW=1_800_000_000_000;
const person={id:'test-user'};
const session=(suffix,expires=NOW+30_000)=>({access_token:'access-'+suffix,refresh_token:'refresh-'+suffix,user:person,expires_at:expires/1000});
const storage=(seed=session('old'))=>{
  const data=new Map([[AUTH_KEY,JSON.stringify(seed)],['draft','do not touch']]);
  return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
};
const ok=(s=session('new',NOW+3600000))=>Response.json(s);
const failed=(status,code)=>Response.json({error_code:code},{status});
const client=(store,fetchImpl,more={})=>createSyncClient({storage:store,fetchImpl,now:()=>NOW,sleep:async()=>{},...more});
test('valid session does not contact Supabase',async()=>{
  let calls=0;const c=client(storage(session('old',NOW+600000)),async()=>{calls++;throw Error('unexpected')});
  assert.equal((await c.getHeaders()).Authorization,'Bearer access-old');assert.equal(calls,0);
});
test('near expiry renews and persists the rotated token',async()=>{
  const st=storage();let calls=0;const c=client(st,async(url,opts)=>{calls++;assert.match(url,/grant_type=refresh_token/);assert.equal(JSON.parse(opts.body).refresh_token,'refresh-old');return ok()});
  assert.equal((await c.getHeaders()).Authorization,'Bearer access-new');assert.equal(calls,1);assert.equal(JSON.parse(st.getItem(AUTH_KEY)).refresh_token,'refresh-new');
});
test('network interruption recovers automatically after one retry',async()=>{
  const st=storage();let calls=0;const c=client(st,async()=>{if(++calls===1)throw new TypeError('network');return ok()});
  assert.equal((await c.getHeaders()).Authorization,'Bearer access-new');assert.equal(calls,2);
});
test('network unavailable preserves account and drafts; next request recovers',async()=>{
  const st=storage();let offline=true,calls=0;const c=client(st,async()=>{calls++;if(offline)throw new TypeError('network');return ok()});
  await assert.rejects(c.getHeaders(),/自动重试/);assert.equal(calls,2);assert.equal(JSON.parse(st.getItem(AUTH_KEY)).refresh_token,'refresh-old');assert.equal(st.getItem('draft'),'do not touch');offline=false;assert.equal((await c.getHeaders()).Authorization,'Bearer access-new');
});
test('proactive refresh failure can continue using a still-valid token',async()=>{
  const st=storage(session('old',NOW+180000));const c=client(st,async()=>failed(503,'unavailable'));
  assert.equal((await c.getHeaders()).Authorization,'Bearer access-old');assert.ok(c.getSession());
});
test('same tab concurrent operations share one refresh',async()=>{
  let calls=0;const c=client(storage(),async()=>{calls++;await Promise.resolve();return ok()});
  const headers=await Promise.all([c.getHeaders(),c.getHeaders(),c.getHeaders()]);assert.equal(calls,1);assert.ok(headers.every(h=>h.Authorization==='Bearer access-new'));
});
test('two tabs share rotated token under the origin lock',async()=>{
  let tail=Promise.resolve(),calls=0;const locks={request(_name,_opts,fn){const next=tail.then(fn);tail=next.catch(()=>{});return next;}};
  const st=storage(),fetch=async()=>{calls++;return ok()},a=client(st,fetch,{locks}),b=client(st,fetch,{locks});
  const headers=await Promise.all([a.getHeaders(),b.getHeaders()]);assert.equal(calls,1);assert.ok(headers.every(h=>h.Authorization==='Bearer access-new'));
});
test('server explicitly revoked token clears login only, never drafts',async()=>{
  const st=storage();const c=client(st,async()=>failed(400,'refresh_token_not_found'));
  await assert.rejects(c.getHeaders(),/重新登录/);assert.equal(st.getItem(AUTH_KEY),null);assert.equal(st.getItem('draft'),'do not touch');
});
test('unknown policy or gateway error keeps existing credentials',async()=>{
  const st=storage();const c=client(st,async()=>failed(403,'gateway_unknown'));
  await assert.rejects(c.getHeaders(),/原凭证/);assert.ok(st.getItem(AUTH_KEY));
});
test('logout during a pending refresh cannot restore the old session',async()=>{
  let release,started;const ready=new Promise(resolve=>started=resolve),pending=new Promise(resolve=>release=resolve);const st=storage();
  const c=client(st,async url=>{if(url.includes('logout'))return new Response(null,{status:204});started();return pending;});
  const request=c.getHeaders();await ready;await c.logout();release(ok());await assert.rejects(request,/重新登录/);assert.equal(st.getItem(AUTH_KEY),null);
});
test('explicit 401 forces refresh even for a not-yet-expired token',async()=>{
  const st=storage(session('old',NOW+600000));let calls=0;const c=client(st,async()=>{calls++;return ok()});
  assert.equal((await c.getHeaders({force:true,rejectedToken:'access-old'})).Authorization,'Bearer access-new');assert.equal(calls,1);
  assert.equal((await c.getHeaders({force:true,rejectedToken:'access-old'})).Authorization,'Bearer access-new');assert.equal(calls,1);
});
