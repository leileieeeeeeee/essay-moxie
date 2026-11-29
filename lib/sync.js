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
export function createSyncClient({onAuthChange=()=>{},storage=storageOrMemory(),fetchImpl=globalThis.fetch}={}) {
  let auth;
  try {auth=JSON.parse(storage.getItem(AUTH_KEY)||'null');}catch {auth=null;}
  let refreshing=null;
  let verifiedUser=null;
  const saveAuth=()=>{if(auth)storage.setItem(AUTH_KEY,JSON.stringify(auth));else storage.removeItem(AUTH_KEY);onAuthChange(getSession());};
  const getSession=()=>auth?.access_token?{user:auth.user||null,expiresAt:(auth.expires_at||parseJWT(auth.access_token).exp||0)*1000}:null;
  async function jsonRequest(path,{method='GET',body,headers={},signal}={}) {
    let response;
    try {response=await fetchImpl(`${SUPABASE_URL}${path}`,{method,headers:{apikey:SUPABASE_PUBLIC_KEY,'Content-Type':'application/json',...headers},...(body!==undefined?{body:JSON.stringify(body)}:{}),cache:'no-store',credentials:'omit',signal:signal||AbortSignal.timeout(25_000)});}catch {throw new Error('云同步网络连接失败，本机内容已保留。');}
    const text=await response.text(); let result;
    try{result=text?JSON.parse(text):null;}catch{result=null;}
    if(!response.ok) {
      const message=result?.msg||result?.message||result?.error_description||result?.error||`请求失败（${response.status}）`;
      const error=new Error(typeof message==='string'?message:'账号服务暂不可用');error.status=response.status;throw error;
    }
    return result;
  }
  async function login(email,password) {
    if(typeof email!=='string'||!email.trim()||typeof password!=='string'||!password)throw new Error('请填写邮箱与密码。');
    const response=await jsonRequest('/auth/v1/token?grant_type=password',{method:'POST',body:{email:email.trim(),password}});
    if(!response?.access_token||!response?.user?.id)throw new Error('登录响应不完整，请稍后再试。');
    auth=response;verifiedUser=response.user;saveAuth();return getSession();
  }
  async function logout() {
    const token=auth?.access_token;auth=null;verifiedUser=null;saveAuth();
    if(token){try{await jsonRequest('/auth/v1/logout',{method:'POST',headers:{Authorization:`Bearer ${token}`}});}catch{/* Local logout still succeeds even offline. */}}
  }
  async function ensureSession() {
    if(!auth?.access_token)throw new Error('请先登录原来的同步账号。');
    const exp=Number(auth.expires_at||parseJWT(auth.access_token).exp||0)*1000;
    if(exp>Date.now()+60000)return auth;
    if(!auth.refresh_token){auth=null;verifiedUser=null;saveAuth();throw new Error('登录已过期，请重新登录。');}
    if(!refreshing)refreshing=(async()=>{
      try {
        const response=await jsonRequest('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:auth.refresh_token}});
        if(!response?.access_token||!response?.user?.id)throw new Error('登录刷新响应不完整。');
        auth=response;verifiedUser=response.user;saveAuth();return auth;
      } catch(error) {
        if(error.status===400||error.status===401||error.status===403){auth=null;verifiedUser=null;saveAuth();throw new Error('登录已过期，请重新登录。');}
        throw error;
      } finally {refreshing=null;}
    })();
    return refreshing;
  }
  async function getHeaders() {const session=await ensureSession();return {apikey:SUPABASE_PUBLIC_KEY,Authorization:`Bearer ${session.access_token}`};}
  async function getUser() {
    const session=await ensureSession();
    if(verifiedUser?.id&&session.user?.id===verifiedUser.id)return verifiedUser;
    const user=await jsonRequest('/auth/v1/user',{headers:{Authorization:`Bearer ${session.access_token}`}});
    if(!user?.id)throw new Error('无法核实当前账号，请重新登录。');
    verifiedUser=user;auth.user=user;saveAuth();return user;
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
