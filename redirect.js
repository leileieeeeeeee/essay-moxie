const destination='https://jamin-ielts-writing-studio.tender-vole-1653.chatgpt.site';
try {const old=localStorage.getItem('essay-moxie-v2');if(old){JSON.parse(old);if(!localStorage.getItem('essay-moxie-legacy-20261129'))localStorage.setItem('essay-moxie-legacy-20261129',old);localStorage.removeItem('essay-moxie-v2');}} catch {document.getElementById('redirect-status').textContent='旧数据保留在本机。点击上方按钮进入新版。';}
if('serviceWorker' in navigator)navigator.serviceWorker.getRegistrations().then(rs=>Promise.all(rs.filter(r=>new URL(r.scope).origin===location.origin&&new URL(r.scope).pathname===new URL('./',location.href).pathname).map(r=>r.unregister()))).catch(()=>{});
const safeHash=/^#(?:home|task1|task2|words|history|settings|learn\/task[12]-\d{2})$/.test(location.hash)?location.hash:'';
setTimeout(()=>location.replace(destination+'/'+safeHash),1200);
