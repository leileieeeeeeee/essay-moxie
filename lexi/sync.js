'use strict';
// Public Supabase configuration. No admin key. The access token lives in this tab's memory only.
const lexiSync=(()=>{
  const host='https://jszwddbnryqumbyxopzh.supabase.co';
  const publicKey='sb_publishable_UguHYWQ7TJh-TQrbd8UkNw_7JVSRPAg';
  const table='/rest/v1/lexi_progress_v1';
  const fields='revision,updated_at';
  let session=null, remote, attempt=0;
  const conflict='云端版本已变化。已停止上传，请刷新云端状态，比较进度后再操作。';
  const blurb='<p class="notes">免登录就能练习。进度自动保存在本机，只有你确认上传时才会发送到 Supabase。换设备时，用相同账号取回进度。</p>';
  const localInfo=()=>'<div class="slot mini"><b>本机</b>　'+num(Object.keys(state.history).length)+' 词有记录 · 已掌握 '+num(mastered())+' 词 · 自加 '+num(state.extras.length)+' 题</div>';
  const latest=()=>remote?'第 '+remote.revision+' 版 · '+esc(new Date(remote.updated_at).toLocaleString('zh-CN',{hour12:false})):'还没有云端进度';
  const showMessage=(s,isError=true)=>s?'<p role="status" class="'+(isError?'errorbox':'sync-success')+'">'+esc(s)+'</p>':'';
  const fail=msg=>{throw new Error(msg)};
  function active(id){return id===attempt&&dlg.open&&!!$('#syncBox')}
  function show(content,title='云端同步'){
    modal(title,'<div id="syncBox">'+content+'</div>');
  }
  function waiting(text){
    const id=++attempt;
    show('<p role="status" class="notes">'+text+'…</p>');
    return id;
  }
  function loginForm(msg='',error=true,create=false,email=''){
    const label=create?'注册账号':'登录';
    show(blurb+showMessage(msg,error)+'<form id="lexiSignIn" data-mode="'+(create?'signup':'login')+'" method="post" autocomplete="on">'+
      '<label class="label" for="syncUser">邮箱</label><input class="field" required id="syncUser" type="email" autocomplete="username" autocapitalize="none" maxlength="254" value="'+esc(email)+'">'+
      '<label class="label" for="syncPwd">密码</label><input class="field" required id="syncPwd" type="password" autocomplete="'+(create?'new':'current')+'-password" '+(create?'minlength="8" placeholder="至少 8 位"':'')+'>'+
      '<button class="btn primary sync-wide" type="submit">'+label+'</button></form>'+
      '<div class="between sync-links">'+act(create?'cloud':'cloudRegister',create?'已有账号？去登录':'注册新账号','text accent')+act('close','继续本地练习','text')+'</div>'+
      '<p class="mini">'+(create?'和雅思写作工具共用账号。请使用可接收验证邮件的邮箱，验证后回到这里登录。':'可用雅思写作工具的邮箱账号。此页刷新后需要重新登录。')+'</p>',create?'注册同步账号':'云端同步');
  }
  function panel(msg='',error=true){
    if(!session){loginForm(msg,error);return}
    const valid=remote!==undefined;
    show('<div class="between sync-id"><b>'+esc(session.email)+'</b>'+act('cloudLogout','退出登录','text accent')+'</div>'+
      showMessage(msg,error)+localInfo()+
      '<div class="slot mini"><b>云端</b>　'+(valid?latest():'尚未读取')+'</div>'+
      '<div class="two">'+(valid?act('cloudUpload','上传本机进度','btn primary'):'')+(remote?act('cloudLoad','从云端恢复'):'')+act('cloudRefresh','刷新状态','text accent')+'</div>'+
      '<hr class="sep"><p class="notes">手动同步包含练习设置、错题、掌握状态、测评和自加题目。每个账号保留一个版本，两台设备的记录不会自动合并。退出登录后本机仍保留进度。</p>'+
      '<div class="two">'+act('backup','导出本机备份','text accent')+act('close','返回练习','text')+'</div>');
  }
  async function api(path,{method='GET',body,token,write=false}={}){
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
    try{
      let r;
      try{
        const headers={apikey:publicKey,'Content-Type':'application/json'};
        if(token)headers.Authorization='Bearer '+token;
        if(write)headers.Prefer='return=representation';
        r=await fetch(host+path,{method,cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal,headers,body:body?JSON.stringify(body):undefined});
      }catch(e){fail(write?'未收到上传结果。联网后请先刷新云端状态。':'无法连接同步服务，请检查网络。本机练习不受影响。')}
      let x=await r.json().catch(()=>null);
      if(r.ok)return x;
      if(r.status===429||x?.error_code==='over_email_send_rate_limit')fail('请求次数过多，请稍后重试。');
      if(x?.error_code==='email_not_confirmed')fail('请先在邮箱中确认账号，然后回到这里登录。');
      if(path.includes('grant_type=password'))fail('邮箱或密码不正确，或账号暂时无法登录。');
      if(x?.error_code==='email_address_not_authorized'||/email address not authorized/i.test(x?.msg||''))fail('当前邮件服务仅允许项目成员接收验证邮件。已有账号可登录，也可以免登录练习和导出备份。');
      if(path.includes('/signup'))fail('注册未完成。请检查邮箱、密码强度或邮件发送限制。已有账号可直接登录。');
      if(r.status===401){session=null;remote=undefined;fail('登录已过期，请重新登录。')}
      if(r.status===409||x?.code==='23505')fail(conflict);
      if(r.status===413||x?.code==='23514')fail('备份格式不符或超过云端 4 MB 限制，请导出本机备份。');
      if(r.status===403)fail('该账号暂时没有同步权限。请用已验证的邮箱账号登录。');
      fail('同步服务暂时不可用。本机进度仍然保留。');
    }finally{clearTimeout(timer)}
  }
  function own(){return table+'?user_id=eq.'+encodeURIComponent(session.uid)}
  async function refresh(){
    const id=waiting('读取云端状态');
    remote=undefined;
    try{
      const rows=await api(own()+'&select='+fields,{token:session.token});
      if(!active(id))return;
      if(!Array.isArray(rows)||rows.length>1||(rows.length&&!Number.isSafeInteger(rows[0].revision)))fail('无法确认云端版本，请稍后重试。');
      remote=rows[0]||null;
      panel();
    }catch(e){if(active(id))panel(e.message)}
  }
  async function auth(email,password,create){
    const id=waiting(create?'正在注册':'正在登录');
    try{
      const path=create?'/auth/v1/signup?redirect_to='+encodeURIComponent(location.origin+location.pathname):'/auth/v1/token?grant_type=password';
      const x=await api(path,{method:'POST',body:{email,password}});
      if(!active(id))return;
      if(create&&!x?.access_token){loginForm('如果收到验证邮件，请打开邮件中的链接，再回到这里登录。已有账号可以直接登录。',false,false,email);return}
      if(!x?.access_token||!x?.user?.id||x.user.is_anonymous)fail('账号验证失败，请重试。');
      session={uid:x.user.id,email:x.user.email||email,token:x.access_token};
      await refresh();
    }catch(e){if(active(id))loginForm(e.message,true,create,email)}
  }
  async function upload(){
    if(!session||remote===undefined)return;
    const id=waiting('保存到云端'),rev=remote?.revision||0;
    try{
      const body={revision:rev+1,payload:{format:'lexi-backup-v1',date:day(),state}};
      if(!rev)body.user_id=session.uid;
      if(new Blob([JSON.stringify(body)]).size>4194304)fail('备份超过 4 MB，请导出本机备份。');
      const path=rev?own()+'&revision=eq.'+rev+'&select='+fields:table+'?select='+fields;
      const rows=await api(path,{method:rev?'PATCH':'POST',body,token:session.token,write:true});
      if(!active(id))return;
      if(!Array.isArray(rows)||rows.length!==1||rows[0].revision!==rev+1)fail(conflict);
      remote=rows[0];panel('已保存到云端。新设备登录后可选择「从云端恢复」。',false);
    }catch(e){if(active(id)){remote=undefined;panel(e.message)}}
  }
  async function restore(){
    if(!session||!remote)return;
    const id=waiting('获取云端进度');
    try{
      const rows=await api(own()+'&revision=eq.'+remote.revision+'&select=payload',{token:session.token});
      if(!active(id))return;
      if(!Array.isArray(rows)||rows.length!==1)fail('云端进度已变化，请先刷新状态。');
      fileMode='cloud';importJSON(rows[0].payload);
    }catch(e){if(active(id)){pending=null;remote=undefined;panel(e.message)}}
  }
  function run(action){
    switch(action){
      case 'cloud':session?refresh():loginForm();break;
      case 'cloudRegister':loginForm('',true,true,$('#syncUser')?.value||'');break;
      case 'cloudRefresh':if(session)refresh();break;
      case 'cloudLogout':{
        const tok=session?.token;++attempt;session=null;remote=undefined;
        if(tok)api('/auth/v1/logout?scope=local',{method:'POST',token:tok}).catch(()=>{});
        loginForm('已退出此页面的登录。本机练习记录仍然保留。',false);break;
      }
      case 'cloudUpload':
        if(!session||remote===undefined)return;
        show('<p class="notes">上传到 '+esc(session.email)+'</p>'+localInfo()+
          (remote?'<p class="errorbox">将替换云端的'+latest()+'。如果其他设备的进度更新，请取消并先从云端恢复。</p>':'<p class="notes">将首次保存本机的学习记录、设置、测评和自加题目。</p>')+
          '<div class="two">'+act('cloudConfirm',remote?'确认替换云端进度':'确认上传','btn primary')+act('cloudRefresh','取消')+'</div>','上传本机进度');break;
      case 'cloudConfirm':upload();break;
      case 'cloudLoad':restore();break;
    }
  }
  document.addEventListener('submit',e=>{
    if(e.target.id!=='lexiSignIn')return;
    e.preventDefault();auth($('#syncUser').value.trim(),$('#syncPwd').value,e.target.dataset.mode==='signup');
  });
  return {run};
})();
