(function(){var s=document.getElementById('neta-splash');if(!s)return;var t0=Date.now(),done=false;
function finish(){if(done)return;done=true;setTimeout(function(){s.className+=' neta-splash-out';setTimeout(function(){if(s.parentNode)s.parentNode.removeChild(s)},220)},Math.max(0,1000-(Date.now()-t0)))}
window.netaSplashDone=finish;
if(document.readyState==='complete')finish();else window.addEventListener('load',finish);})();
