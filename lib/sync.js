/* Original account/table retained; all new records are explicitly IELTS-prefixed. */
export const SUPABASE_URL = 'https://jszwddbnryqumbyxopzh.supabase.co';
export const SUPABASE_PUBLIC_KEY = 'sb_publishable_UguHYWQ7TJh-TQrbd8UkNw_7JVSRPAg';
export const AUTH_KEY = 'essay-moxie-auth-v1';
export const RECORD_PREFIX = 'ielts-v1-';

function validRecordId(id) {
  if(typeof id!=='string'||!/^ielts-v1-[A-Za-z0-9_-]{1,220}$/.test(id))throw new Error('练习记录编号无效。');
  return id;
}
function parseJWT(token) {
  try {const value=token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'); return JSON.parse(atob(value.padEnd(Math.ceil(value.length/4)*4,'=')));}catch{return {};}
}
function storageOrMemory() {
  try {if(globalThis.localStorage)return globalThis.localStorage;}catch{}
  const values=new Map(); return {getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
}
export function createSyncClient({onAuthChange=()=>{},storage=storageOrMemory(),fetchImpl=globalThis.fetch,now=Date.now,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms)),locks=globalThis.navigator?.locks}={}) {
  let auth;
  try {auth=JSON.parse(storage.getItem(AUTH_KEY)||'null');}catch {auth=null;}
  let refreshing=null, revision=0;
  let verifiedUser=null;
  const saveAuth=()=>{if(auth)storage.setItem(AUTH_KEY,JSON.stringify(auth));else storage.removeItem(AUTH_KEY);onAuthChange(getSession());};
  const expiresAt=session=>Number(session?.expires_at||parseJWT(session?.access_token||'').exp||0)*1000;
  const getSession=()=>auth?.access_token?{user:auth.user||null,expiresAt:expiresAt(auth)}:null;
  const readStored=()=>{try{return JSON.parse(storage.getItem(AUTH_KEY)||'null');}catch{return undefined;}};
  // Adopt rotated credentials from another tab, but never silently change accounts.
  function adoptStored() {
    const stored=readStored();
    if(stored===undefined||!auth)return;
    if(!stored?.access_token||stored.user?.id!==auth.user?.id){
      auth=null;verifiedUser=null;revision++;onAuthChange(getSession());return;
    }
    if(stored.access_token!==auth.access_token||stored.refresh_token!==auth.refresh_token){
      auth=stored;verifiedUser=null;revision++;onAuthChange(getSession());
    }
  }
  const expiredError=()=>Object.assign(new Error('登录凭证已失效，请重新登录；本机练习已保留。'),{code:'auth_expired'});
  const transient=error=>error.code==='auth_network'||error.status===429||error.status>=500;
  const withRefreshLock=fn=>locks?.request?locks.request(AUTH_KEY+'-refresh',{mode:'exclusive'},fn):fn();

  async function jsonRequest(path,{method='GET',body,headers={},signal}={}) {
    let response;
    try {response=await fetchImpl(`${SUPABASE_URL}${path}`,{method,headers:{apikey:SUPABASE_PUBLIC_KEY,'Content-Type':'application/json',...headers},...(body!==undefined?{body:JSON.stringify(body)}:{}),cache:'no-store',credentials:'omit',signal:signal||AbortSignal.timeout(25_000)});}catch (cause) {const isRefresh=path.includes('grant_type=refresh_token');const detail=cause?.name==='TimeoutError'||cause?.name==='AbortError'?'连接超时':'网络不可达';throw Object.assign(new Error(isRefresh?'登录凭证自动续期失败（'+detail+'），账号及本机内容已保留；请检查网络后重试。':'账号或云同步服务'+detail+'，本机内容已保留。'),{code:'auth_network'});}
    let text;
    try {text=await response.text();}catch {throw Object.assign(new Error('账号服务响应中断；原凭证和本机内容已保留。'),{code:'auth_network'});}
    let result;
    try{result=text?JSON.parse(text):null;}catch{result=null;}
    if(!response.ok) {
      const message=result?.msg||result?.message||result?.error_description||result?.error||`请求失败（${response.status}）`;
      const error=new Error(typeof message==='string'?message:'账号服务暂不可用');error.status=response.status;error.providerCode=result?.error_code||result?.code||result?.error;throw error;
    }
    return result;
  }
  async function login(email,password) {
    if(typeof email!=='string'||!email.trim()||typeof password!=='string'||!password)throw new Error('请填写邮箱与密码。');
    const response=await jsonRequest('/auth/v1/token?grant_type=password',{method:'POST',body:{email:email.trim(),password}});
    if(!response?.access_token||!response?.user?.id)throw new Error('登录响应不完整，请稍后再试。');
    revision++;auth=response;verifiedUser=response.user;saveAuth();return getSession();
  }
  async function logout() {
    adoptStored();const token=auth?.access_token;revision++;auth=null;verifiedUser=null;saveAuth();
    if(token){try{await jsonRequest('/auth/v1/logout',{method:'POST',headers:{Authorization:`Bearer ${token}`}});}catch{/* Local logout still succeeds even offline. */}}
  }
  async function ensureSession({minValidityMs=300_000,force=false,rejectedToken=null}={}) {
    adoptStored();
    if(!auth?.access_token)throw expiredError();
    const fresh=()=>expiresAt(auth)>now()+minValidityMs;
    const needsRefresh=()=>force?(!rejectedToken||auth?.access_token===rejectedToken):!fresh();
    if(!needsRefresh())return auth;
    if(!refreshing)refreshing=withRefreshLock(async()=>{
      adoptStored();if(!auth?.access_token)throw expiredError();
      if(!needsRefresh())return auth;
      if(!auth.refresh_token){revision++;auth=null;verifiedUser=null;saveAuth();throw expiredError();}
      // Read the latest token under a browser-wide lock; share a single refresh promise per tab.
      const original=auth, started=revision;
      for(let attempt=0;attempt<2;attempt++){
        try {
          const response=await jsonRequest('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:original.refresh_token},signal:AbortSignal.timeout(12_000)});
          if(!response?.access_token||!response?.refresh_token||response?.user?.id!==original.user?.id)throw new Error('登录续期响应不完整；原凭证已保留，请稍后重试。');
          adoptStored();
          if(!auth||auth.user?.id!==original.user?.id)throw expiredError();
          if(revision!==started)return auth;
          revision++;auth=response;verifiedUser=response.user;saveAuth();return auth;
        } catch(error) {
          adoptStored();
          if(!auth||auth.user?.id!==original.user?.id)throw expiredError();
          if(revision!==started)return auth;
          if(transient(error)){
            if(attempt===0){await sleep(1200);adoptStored();if(!auth)throw expiredError();if(revision!==started)return auth;continue;}
            // A proactive refresh can fail while the old JWT is still sufficiently valid.
            if(!force&&expiresAt(auth)>now()+60_000)return auth;
            throw Object.assign(new Error('登录凭证暂未续期（'+(error.status?'服务暂时异常 '+error.status:'网络不可达或超时')+'）。已保留账号及本机练习，恢复网络后会自动重试。'),{code:'auth_refresh_transient'});
          }
          const invalid=error.status===401||['refresh_token_not_found','refresh_token_already_used','session_not_found','session_expired','invalid_grant','user_not_found'].includes(error.providerCode);
          if(invalid){revision++;auth=null;verifiedUser=null;saveAuth();throw expiredError();}
          // Unknown 4xx/403 can be gateway or policy failures; don't destroy a recoverable session.
          throw Object.assign(new Error('登录续期未完成'+(error.status?'（HTTP '+error.status+'）':'')+'；原凭证和本机练习已保留，请稍后重试。'),{code:'auth_refresh_failed'});
        }
      }
    }).finally(()=>{refreshing=null;});
    return refreshing;
  }
  async function getHeaders(options) {const session=await ensureSession(options);return {apikey:SUPABASE_PUBLIC_KEY,Authorization:`Bearer ${session.access_token}`};}
  async function getUser() {
    const session=await ensureSession();
    if(verifiedUser?.id&&session.user?.id===verifiedUser.id)return verifiedUser;
    const user=await jsonRequest('/auth/v1/user',{headers:{Authorization:`Bearer ${session.access_token}`}});
    if(!user?.id)throw new Error('无法核实当前账号，请重新登录。');
    adoptStored();if(auth?.user?.id!==user.id)throw expiredError();verifiedUser=user;auth.user=user;saveAuth();return user;
  }
  async function loadRecords() {
    const user=await getUser();const headers=await getHeaders();const records=[];
    for(let offset=0;offset<10000;offset+=500) {
      const query=new URLSearchParams({select:'client_id,payload,updated_at,deleted_at',user_id:`eq.${user.id}`,client_id:'like.ielts-v1-*',order:'updated_at.asc,client_id.asc',limit:'500',offset:String(offset)});
      const rows=await jsonRequest(`/rest/v1/essay_records?${query}`,{headers});
      if(!Array.isArray(rows))throw new Error('云端记录格式错误，本机内容已保留。');
      for(const row of rows)if(typeof row.client_id==='string'&&row.client_id.startsWith(RECORD_PREFIX))records.push({id:row.client_id,payload:row.payload,updatedAt:row.updated_at,deletedAt:row.deleted_at||null});
      if(rows.length<500)return records;
    }
    throw new Error('云端记录超过读取上限，本次未合并，请先导出较早记录。');
  }
  async function saveRecord(record) {
    const id=validRecordId(record.id);
    if(!record.payload||typeof record.payload!=='object'||Array.isArray(record.payload)||JSON.stringify(record.payload).length>200000)throw new Error('记录过大或格式不正确。');
    const updatedAt=record.updatedAt||new Date().toISOString();
    if(!Number.isFinite(Date.parse(updatedAt)))throw new Error('记录更新时间无效。');
    const user=await getUser();const headers=await getHeaders();
    await jsonRequest('/rest/v1/essay_records?on_conflict=user_id,client_id',{method:'POST',headers:{...headers,Prefer:'resolution=merge-duplicates,return=minimal'},body:[{user_id:user.id,client_id:id,payload:record.payload,updated_at:updatedAt,deleted_at:record.deletedAt||null}]});
    return {...record,id,updatedAt};
  }
  async function deleteRecord(id) {
    validRecordId(id);const user=await getUser();const headers=await getHeaders();const timestamp=new Date().toISOString();
    const query=new URLSearchParams({user_id:`eq.${user.id}`,client_id:`eq.${id}`});
    await jsonRequest(`/rest/v1/essay_records?${query}`,{method:'PATCH',headers:{...headers,Prefer:'return=minimal'},body:{deleted_at:timestamp,updated_at:timestamp}});
    return {id,deletedAt:timestamp,updatedAt:timestamp};
  }
  return {login,logout,getSession,ensureSession,getHeaders,getUser,loadRecords,saveRecord,deleteRecord};
}

/** Merge per-record snapshots without discarding unsent edits on first login. */
export function mergeRecords(localRecords=[],remoteRecords=[]) {
  const merged=new Map(localRecords.map(r=>[r.id,{...r}]));
  for(const remote of remoteRecords) {
    if(!remote.id?.startsWith(RECORD_PREFIX))continue;
    const local=merged.get(remote.id);
    if(!local || (!local.dirty && Date.parse(remote.updatedAt)>=Date.parse(local.updatedAt)))merged.set(remote.id,{...remote,dirty:false});
    else if(local.dirty && Date.parse(remote.updatedAt)>Date.parse(local.updatedAt))merged.set(remote.id,{...local,conflict:{remote},syncError:'云端有更新版本；本机草稿已保留，请选择需要保留的版本。'});
  }
  return [...merged.values()];
}

