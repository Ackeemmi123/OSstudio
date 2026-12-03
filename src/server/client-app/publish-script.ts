/**
 * The publish journey's look and its one piece of script, put on every
 * screen by the shell (pages.ts). Kept apart from publish-status.ts so the
 * shell can take them without the status screens taking the shell in a
 * circle.
 *
 * The script is comfort only; every screen works without it:
 * - while a publish runs it asks /app/publish/status every few seconds
 *   (only while the page is in view) and shows the next step in place, so
 *   the change is told to a screen reader too (role="status");
 * - it keeps what a publish form held on this phone (localStorage) until the
 *   change is live, so a publish that fails after the answer loses nothing:
 *   "Try again" sends the same again, through the same checks. Forgotten when
 *   the change is live, after a day, or on signing out.
 */

/** Where the kept form waits. One at a time: the latest publish form sent from this phone. */
const DRAFT_KEY = "client-app-draft";

export const JOURNEY_STYLES = `
.journey{margin:1rem 0;border-radius:1rem;padding:1.1rem 1.25rem 1.25rem;background:var(--stone);color:var(--ink)}
.journey .headline{margin:0;font-size:1.75rem;line-height:1.15;font-weight:700;letter-spacing:-.01em;text-wrap:balance}
.journey p{margin:.6rem 0 0}
.journey .leave{font-weight:650;margin-top:1rem}
.journey.live{background:var(--pine);color:var(--paper)}
.journey.live .headline{font-size:clamp(1.75rem,1rem + 4vw,2.25rem);line-height:1.08;letter-spacing:-.015em}
.journey.live a{color:var(--paper)}
.journey.live .button.on-pine{background:var(--paper);color:var(--pine);border-color:var(--paper);margin-top:1rem}
.journey.failed{background:#f8ebe9;border-left:.3rem solid var(--alert)}
ol.steps{list-style:none;margin:1rem 0 0;padding:0}
ol.steps li{position:relative;display:flex;gap:.75rem;align-items:flex-start;margin:0;padding:0 0 1rem}
ol.steps li:last-child{padding-bottom:0}
ol.steps li:not(:last-child)::after{content:"";position:absolute;left:calc(.8rem - 1px);top:1.7rem;bottom:.1rem;width:2px;background:var(--muted);opacity:.4}
ol.steps li.done:not(:last-child)::after{background:var(--pine);opacity:1}
.journey.live ol.steps li:not(:last-child)::after{background:var(--paper);opacity:.7}
.step-mark{flex:none;box-sizing:border-box;width:1.6rem;height:1.6rem;border-radius:50%;border:2px solid var(--muted);background:var(--paper);display:grid;place-items:center}
.step-mark svg{width:1rem;height:1rem}
li.done .step-mark{background:var(--pine);border-color:var(--pine);color:var(--paper)}
li.now .step-mark{border:.3rem solid var(--pine)}
li.now .step-mark::before{content:"";width:.4rem;height:.4rem;border-radius:50%;background:var(--pine)}
li.stopped .step-mark{background:var(--alert);border-color:var(--alert);color:var(--paper)}
.journey.live li.done .step-mark{background:var(--paper);border-color:var(--paper);color:var(--pine)}
.step-text{display:flex;flex-direction:column;min-width:0}
.step-label{font-weight:650;line-height:1.6rem}
li.todo .step-label{font-weight:500;color:var(--muted)}
.step-state{font-size:.95rem;line-height:1.35;color:var(--muted)}
.journey.live .step-state{color:var(--paper)}
li.stopped .step-state{color:var(--alert);font-weight:650}
.progress{display:block;width:7rem;max-width:100%;height:.25rem;margin:.45rem 0 .1rem;border-radius:.25rem;background:var(--line);overflow:hidden}
.progress::after{content:"";display:block;width:40%;height:100%;border-radius:inherit;background:var(--pine)}
.journey ol.steps+p{margin-top:1rem}
.journey.compact{padding:.9rem 1.1rem 1rem}
.journey.compact .headline{font-size:1.2rem;line-height:1.3}
.journey.compact ol.steps{margin-top:.6rem}
.journey.compact ol.steps li{padding-bottom:.5rem}
.journey.compact .step-mark{width:1.35rem;height:1.35rem}
.journey.compact .step-mark svg{width:.85rem;height:.85rem}
.journey.compact .step-label{line-height:1.35rem}
.journey.compact ol.steps li:not(:last-child)::after{left:calc(.675rem - 1px);top:1.45rem}
.journey.compact .leave{margin-top:.6rem}
.journey.done{background:#e6f0eb;border-left:.3rem solid var(--pine)}
.journey.done .headline{display:flex;align-items:center;gap:.5rem}
.journey.done .headline svg{flex:none;width:1.35rem;height:1.35rem;padding:.2rem;border-radius:50%;background:var(--pine);color:var(--paper)}
.journey-undo{margin:1rem 0 0}
.retry{margin:1rem 0}
@media (prefers-reduced-motion:no-preference){.progress::after{animation:journey-go 1.6s ease-in-out infinite}.tick li.done:last-child .step-mark,.tick li.stopped .step-mark{animation:journey-tick .35s ease-out}}
@keyframes journey-go{from{transform:translateX(-100%)}to{transform:translateX(250%)}}
@keyframes journey-tick{from{transform:scale(.3)}to{transform:scale(1)}}
`;

export const JOURNEY_SCRIPT = `
(function(){
  var KEY='${DRAFT_KEY}',DAY=86400000;
  function store(){try{return window.localStorage;}catch(e){return null;}}
  function kept(){var s=store();if(!s)return null;try{var d=JSON.parse(s.getItem(KEY)||'null');if(d&&typeof d.action==='string'&&Object.prototype.toString.call(d.fields)==='[object Array]'&&Date.now()-d.at<DAY)return d;}catch(e){}return null;}
  function forget(){var s=store();if(s)try{s.removeItem(KEY);}catch(e){}}
  // disable: for forms put in after the page loaded (the page's own script wired the first ones).
  function wire(root,disable){root.querySelectorAll('form[data-slow]').forEach(function(form){form.addEventListener('submit',function(){
    var s=store();
    if(s&&window.FormData)try{var fields=[];new FormData(form).forEach(function(value,name){if(typeof value==='string')fields.push([name,value]);});
    var text=JSON.stringify({action:form.getAttribute('action'),at:Date.now(),fields:fields});if(text.length<200000)s.setItem(KEY,text);}catch(e){}
    if(disable)form.querySelectorAll('button').forEach(function(button){button.disabled=true;});
  });});}
  wire(document,false);
  // Only for the person signed in: forgotten on signing out, and on any page without a session (another person on
  // this phone signs in through such a page, so never finds it).
  var out=document.querySelectorAll('form[action="/app/sign-out"]');
  if(!out.length)forget();
  out.forEach(function(form){form.addEventListener('submit',forget);});
  function settle(root){
    if(root.querySelector('[data-journey="live"]')){forget();return;}
    var retry=root.querySelector('form[data-retry="typed"]');if(!retry)return;
    var d=kept();if(!d)return;
    var action=retry.getAttribute('action')||'',allowed=(retry.getAttribute('data-allowed')||'').split(' ');
    if(action?d.action!==action:allowed.indexOf(d.action)<0)return;
    retry.setAttribute('action',d.action);
    d.fields.forEach(function(field){var input=document.createElement('input');input.type='hidden';input.name=String(field[0]);input.value=String(field[1]);retry.appendChild(input);});
    retry.hidden=false;
    var note=root.querySelector('[data-kept]');if(note&&d.fields.length)note.hidden=false;
  }
  settle(document);
  var poll=document.querySelector('[data-poll]');
  if(poll&&window.fetch&&window.JSON){
    var src=poll.getAttribute('data-poll'),home=poll.getAttribute('data-home'),panel=document.getElementById('journey-panel'),said=document.getElementById('journey-said');
    var wait=2000,began=Date.now(),timer=0,busy=false,over=false;
    var next=function(){clearTimeout(timer);if(Date.now()-began<900000)timer=setTimeout(check,wait);};
    var check=function(){
      if(over||busy)return;
      if(document.hidden){next();return;}
      busy=true;
      fetch(src,{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}}).then(function(r){
        if(r.status===404){location.reload();return null;}
        return r.ok?r.json():null;
      }).then(function(s){
        busy=false;
        if(!s){wait=Math.min(wait*2,15000);next();return;}
        if(s.step==='building'){wait=3000;next();return;}
        over=true;clearTimeout(timer);
        if(home){location.replace(home);return;}
        if(panel&&typeof s.html==='string'){panel.innerHTML=s.html;panel.classList.add('tick');wire(panel,true);settle(panel);}
        if(said&&typeof s.said==='string')said.textContent=s.said;
      }).catch(function(){busy=false;wait=Math.min(wait*2,15000);next();});
    };
    document.addEventListener('visibilitychange',function(){if(!document.hidden)check();});
    next();
  }
})();`;
