// Homepage: contact form and small UI touches. Kept in a file, not inline, so
// the Content Security Policy can forbid inline scripts entirely.
(function(){
  var f=document.getElementById('cform'), done=document.getElementById('cdone'), err=document.getElementById('cerr'), btn=f.querySelector('button[type=submit]'), body='';
  f.addEventListener('submit',async function(e){
    e.preventDefault();
    var d=Object.fromEntries(new FormData(f)), miss=[],bad=[];
    var need=function(k,ok,what){f.elements[k].setAttribute('aria-invalid',ok?'false':'true');if(!ok){miss.push(what);bad.push(f.elements[k]);}};
    need('name',d.name.trim(),'your name');
    need('company',d.company.trim(),'your company');
    need('email',/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email.trim()),'a valid email');
    need('problem',d.problem.trim().length>=10,'a few words about the problem');
    if(miss.length){err.textContent='Please add '+miss.join(', ')+'.';err.hidden=false;bad[0].focus();return;}
    err.hidden=true; btn.disabled=true; btn.textContent='Sending…';
    body='What is not working today:\n'+d.problem.trim()+'\n\n'+(d.tools.trim()?'What we use now: '+d.tools.trim()+'\n\n':'')+d.name.trim()+'\n'+d.company.trim()+'\n'+d.email.trim()+(d.from?'\n\n(I came from the '+d.from+' demo.)':'');
    var ok=false;
    try{var c=new AbortController(),t=setTimeout(function(){c.abort()},12000);var r=await fetch('/api/contact',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d),signal:c.signal});clearTimeout(t);ok=r.ok&&(await r.json()).ok===true;}catch(x){}
    if(!ok){location.href='mailto:luca@fulcrum.contact?subject='+encodeURIComponent(d.company.trim()+': '+d.problem.trim().split(/[.\n]/)[0].slice(0,60))+'&body='+encodeURIComponent(body);}
    document.getElementById(ok?'cmail':'csent').hidden=true;
    f.hidden=true;done.hidden=false;done.focus({preventScroll:true});done.scrollIntoView({block:'center'});
  });
  f.addEventListener('input',function(e){e.target.removeAttribute('aria-invalid');});
  document.getElementById('ccopy').addEventListener('click',function(){navigator.clipboard&&navigator.clipboard.writeText(body);this.textContent='Copied';});
})();
(function(){
document.getElementById('y').textContent=new Date().getFullYear();
var nav=document.getElementById('nav');
// Safari on iPhone only shows a button's pressed state if the page listens for touches.
addEventListener('touchstart',()=>{},{passive:true});
addEventListener('scroll',()=>nav.classList.toggle('scrolled',scrollY>20),{passive:true});
})();
