/* Bottom bar on every app page: sync progress and the copyright line. */
(function(){
  var COPY='\u00A9 2026 Oxygen Planterium. All Rights Reserved. Copying, Sharing Or Reselling This Software Without Written Permission Is Not Allowed.';
  var busy=0, total=0, finished=0, failed=false, lastOk=0;
  try{ lastOk=Number(localStorage.getItem('nmSyncAt'))||0; }catch(e){}
  var f=window.fetch;
  window.fetch=function(input,init){
    var u=String((input&&input.url)||input||''), track=/\/(rest|storage)\/v1\//.test(u);
    if(!track) return f.apply(this,arguments);
    if(!busy){ total=0; finished=0; } busy++; total++; paint();
    var end=function(ok){ busy--; finished++; if(ok){ failed=false; lastOk=Date.now(); try{ localStorage.setItem('nmSyncAt',String(lastOk)); }catch(e){} } else failed=true; paint(); };
    return f.apply(this,arguments).then(function(r){ end(r.status<500); return r; },function(e){ end(false); throw e; });
  };
  function pending(){ try{ return Number(localStorage.getItem('crPending'))||0; }catch(e){ return 0; } }
  var box, label, pct, fill, lastH=-1;
  function paint(){
    if(!box) return;
    var n=pending(), off=!navigator.onLine, p=busy?Math.round(finished*100/total):(off||failed||n?0:100), t;
    if(off) t='No Internet. Showing Saved Data'+(n?' \u2022 '+n+' Waiting To Sync':'');
    else if(busy) t='Syncing...';
    else if(n) t=n+' Waiting To Sync';
    else if(failed) t='Weak Internet. Showing Saved Data';
    else t='All Data Synced'+(lastOk?' \u2022 '+new Date(lastOk).toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'}):'');
    label.textContent=t; pct.textContent=(off||(!busy&&(n||failed)))?'':p+'%';
    fill.style.width=((off||failed)&&!busy?100:p)+'%'; fill.style.background=(off||(!busy&&(n||failed)))?'#C98A1B':'#2E8B57';
    var h=box.offsetHeight; if(h!==lastH){ lastH=h; document.documentElement.style.setProperty('--footH',h+'px'); try{ window.dispatchEvent(new Event('footh')); }catch(e){} }
  }
  function start(){
    var s=document.createElement('style');
    s.textContent='#syncFoot{position:fixed;left:50%;transform:translateX(-50%);bottom:0;width:100%;max-width:760px;box-sizing:border-box;z-index:60;padding:4px 12px max(4px,calc(env(safe-area-inset-bottom,0px) * .5));background:var(--bg,#f4f8f4);border-top:1px solid var(--line,#cfe0cf);color:var(--muted,#5a6b5a);font-family:system-ui,sans-serif;text-transform:none}#syncFoot .r{display:flex;justify-content:space-between;gap:8px;font-size:11px;font-weight:700}#syncFoot .t{height:4px;border-radius:3px;background:rgba(127,127,127,.28);overflow:hidden;margin:2px 0}#syncFoot .t i{display:block;height:100%;transition:width .3s}#syncFoot .c{font-size:9px;line-height:1.25;text-align:center}body{padding-bottom:var(--footH,48px)}#ownCard{display:none !important}#dock,#rowMoveBar{margin-bottom:var(--footH,48px)}.pane[role="tabpanel"],#fdash{bottom:var(--footH,48px) !important}#toast{margin-bottom:var(--footH,48px)}';
    document.head.appendChild(s);
    box=document.createElement('div'); box.id='syncFoot'; box.setAttribute('role','status');
    box.innerHTML='<div class="r"><span></span><span></span></div><div class="t"><i></i></div><div class="c"></div>';
    var sp=box.querySelectorAll('span'); label=sp[0]; pct=sp[1]; fill=box.querySelector('i'); box.querySelector('.c').textContent=COPY;
    document.body.appendChild(box); paint();
    window.addEventListener('resize',paint); window.addEventListener('orientationchange',function(){ setTimeout(paint,300); }); window.addEventListener('online',paint); window.addEventListener('offline',paint); window.addEventListener('atbar',paint); setInterval(paint,2000);
  }
  if(document.body) start(); else document.addEventListener('DOMContentLoaded',start);
})();
