/**
 * The review bar a client sees on a preview link: comment on any part of a
 * page, see the comments and answers, and approve the version in writing.
 * Each open comment shows as a numbered marker beside the part it is about;
 * a marker opens the comment, with steps to the previous and next one.
 * The bar, its panel and the markers (OWN) are never a part to comment on,
 * so a marker opens its comment in comment mode too.
 * Plain script with no library, added to each page as it is served. It
 * builds every element with textContent, so nothing a person typed is ever
 * read as HTML. Words are in the site's language (Finnish, Swedish or English),
 * in the agency's brand.
 */
import type { ShownBrand } from "@/lib/domain/agency-brand";
import { APPROVAL_STATEMENTS, type ReviewLanguage } from "./review";

const STYLE = `
#rv-bar,#rv-panel{font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;color:#1a1a1a;box-sizing:border-box}
#rv-bar *,#rv-panel *{box-sizing:border-box}
#rv-bar{position:fixed;right:16px;bottom:16px;z-index:2147483646;display:flex;flex-wrap:wrap;gap:6px;align-items:center;max-width:calc(100vw - 32px);background:#fff;border:1px solid #e2e2e2;border-radius:999px;padding:6px 6px 6px 14px;box-shadow:0 10px 30px -10px rgba(0,0,0,.28),0 2px 6px rgba(0,0,0,.06)}
#rv-bar .rv-brand{font-weight:600;color:var(--rv);margin-right:6px}
#rv-bar button,#rv-panel button{font:inherit;border:1px solid var(--rv);color:var(--rv);background:#fff;border-radius:999px;padding:5px 12px;cursor:pointer;transition:background .15s,color .15s,transform .15s}
#rv-bar button:hover,#rv-panel button:hover{transform:translateY(-1px)}
#rv-bar button[aria-pressed=true],#rv-panel button.rv-main{background:var(--rv);color:#fff}
#rv-bar .rv-ok{color:#1f6b3a;font-weight:600;padding:0 8px}
#rv-bar .rv-draft{color:#5d6472;font-weight:600;padding:0 8px;letter-spacing:.02em}
#rv-panel .rv-big{font-size:28px;line-height:1;margin:2px 0 8px;color:#1f6b3a}
#rv-panel p{margin:0 0 8px}
#rv-panel{position:fixed;right:16px;bottom:76px;z-index:2147483647;width:min(380px,calc(100vw - 32px));max-height:min(70vh,560px);overflow:auto;background:#fff;border:1px solid #e2e2e2;border-radius:16px;padding:18px;box-shadow:0 18px 48px -16px rgba(0,0,0,.35);animation:rv-in .2s ease-out}
@keyframes rv-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){#rv-panel{animation:none}#rv-bar button:hover,#rv-panel button:hover{transform:none}}
#rv-panel h2{font:600 15px/1.35 system-ui,-apple-system,"Segoe UI",sans-serif;letter-spacing:0;text-transform:none;margin:0 0 8px}
#rv-panel label{display:block;font-size:13px;margin:8px 0 2px}
#rv-panel input[type=text],#rv-panel input[type=email],#rv-panel textarea{width:100%;font:inherit;border:1px solid #bdbdbd;border-radius:6px;padding:6px 8px}
#rv-panel textarea{min-height:90px}
#rv-panel .rv-check{display:flex;gap:8px;align-items:flex-start;margin-top:10px}
#rv-panel .rv-check input{margin-top:4px}
#rv-panel .rv-quiet{color:#5f5f5f;font-size:12.5px}
#rv-panel .rv-row{display:flex;gap:6px;justify-content:flex-end;margin-top:12px}
#rv-panel .rv-err{color:#a1261a;font-size:13px;margin-top:8px}
#rv-panel ul{list-style:none;margin:0;padding:0}
#rv-panel li{border-top:1px solid #ececec;padding:8px 0}
#rv-panel .rv-trap{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}
.rv-hover{outline:2px dashed var(--rv)!important;outline-offset:2px;cursor:crosshair!important}
#rv-panel .rv-text{white-space:pre-line}
#rv-panel li.rv-go{cursor:pointer}
#rv-panel li.rv-go:hover .rv-text{color:var(--rv)}
#rv-panel .rv-num{display:inline-block;min-width:20px;height:20px;border-radius:10px;background:var(--rv);color:#fff;font-weight:600;font-size:11.5px;line-height:20px;text-align:center;margin-right:6px;padding:0 5px}
.rv-pins{position:absolute;left:0;top:0;width:0;height:0;z-index:2147483645}
.rv-pin{position:absolute;width:30px;height:30px;padding:0;border:2px solid #fff;border-radius:50% 50% 50% 6px;background:var(--rv);color:#fff;font:600 13px/26px system-ui,-apple-system,"Segoe UI",sans-serif;text-align:center;cursor:pointer;box-shadow:0 8px 20px -6px rgba(0,0,0,.45),0 0 0 1px rgba(0,0,0,.06);transition:transform .15s;animation:rv-pop .35s cubic-bezier(.2,.9,.3,1.3) backwards}
.rv-pin::before{content:"";position:absolute;inset:-7px;border-radius:50%;border:2px solid var(--rv);opacity:0;animation:rv-ring 2.6s ease-out infinite;pointer-events:none}
.rv-pin:hover,.rv-pin:focus-visible,.rv-pin.rv-on{transform:scale(1.18)}
.rv-pin.rv-on::before{animation:none;opacity:.5}
.rv-focus{outline:2px solid var(--rv)!important;outline-offset:6px;border-radius:2px}
@keyframes rv-pop{from{opacity:0;transform:scale(.4)}to{opacity:1;transform:none}}
@keyframes rv-ring{0%{opacity:.55;transform:scale(.7)}70%,100%{opacity:0;transform:scale(1.35)}}
@media (prefers-reduced-motion:reduce){.rv-pin,.rv-pin::before{animation:none}.rv-pin:hover,.rv-pin.rv-on{transform:none}}
@media (max-width:699px){#rv-panel.rv-note{max-height:44vh}}
@media print{#rv-bar,#rv-panel,.rv-pins{display:none}}
`;

/** The script; `CONFIG` is replaced with the link's settings as JSON. */
const SCRIPT = `(function(){
if(window.self!==window.top)return;
var C=CONFIG,W=C.words,api="/api/site-reviews/"+C.token,prefix="/s/"+C.token,state={comments:[],approval:null,questions:[],answered:false},mode=false,hovered=null,panel=null;
function el(tag,props,kids){var e=document.createElement(tag);if(props)for(var k in props){if(k==="text")e.textContent=props[k];else if(k==="cls")e.className=props[k];else e.setAttribute(k,props[k]);}(kids||[]).forEach(function(c){if(c)e.appendChild(c);});return e;}
function page(){var p=location.pathname;if(p.indexOf(prefix)===0)p=p.slice(prefix.length);return p||"/";}
function remember(k,v){try{if(v===undefined)return localStorage.getItem("rv-"+k)||"";localStorage.setItem("rv-"+k,v);}catch(e){return "";}}
function load(){return fetch(api,{cache:"no-store"}).then(function(r){return r.ok?r.json():null;}).then(function(s){if(s){state=s;place();draw();}}).catch(function(){});}
function send(path,body){return fetch(api+path,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)}).then(function(r){return r.json().catch(function(){return {};}).then(function(j){if(!r.ok)throw new Error(r.status===429?W.tooMany:r.status===409?W.already:r.status===400?(W["bad"+path.slice(1)]||W.failed):W.failed);return j;});});}
var bar=el("div",{id:"rv-bar",role:"region","aria-label":W.region});bar.style.setProperty("--rv",C.color);
function close(){if(panel){panel.remove();panel=null;}unfocus();}
function open(title,body){close();panel=el("div",{id:"rv-panel",role:"dialog","aria-label":title});panel.style.setProperty("--rv",C.color);panel.appendChild(el("h2",{text:title}));body.forEach(function(b){panel.appendChild(b);});document.body.appendChild(panel);var f=panel.querySelector("input,textarea");if(f)f.focus();}
function field(id,label,type,value){var w=el("div");w.appendChild(el("label",{"for":id,text:label}));var i=type==="textarea"?el("textarea",{id:id}):el("input",{id:id,type:type});if(value)i.value=value;w.appendChild(i);return w;}
function trap(){var t=el("div",{cls:"rv-trap","aria-hidden":"true"});t.appendChild(el("input",{id:"rv-website",type:"text",tabindex:"-1",autocomplete:"off"}));return t;}
function row(buttons){return el("div",{cls:"rv-row"},buttons);}
function error(msg){var e=panel&&panel.querySelector(".rv-err");if(!e&&panel){e=el("p",{cls:"rv-err",role:"alert"});panel.appendChild(e);}if(e)e.textContent=msg;}
function val(id){var e=document.getElementById(id);return e?e.value:"";}
function describe(t){var words=(t.getAttribute("alt")||t.textContent||"").replace(/\\s+/g," ").trim();return (t.tagName.toLowerCase()+(words?": "+words.slice(0,120):"")).slice(0,300);}
function commentOn(target){setMode(false);var what=describe(target);open(W.commentTitle,[el("p",{cls:"rv-quiet",text:W.onPage+" "+page()+(what?" · "+what:"")}),field("rv-body",W.whatChange,"textarea"),field("rv-author",W.yourName,"text",remember("name")),trap(),row([el("button",{type:"button",text:W.cancel}),el("button",{type:"button",cls:"rv-main",text:W.send})])]);var b=panel.querySelectorAll("button");b[0].onclick=close;b[1].onclick=function(){b[1].disabled=true;remember("name",val("rv-author"));send("/comments",{page:page(),target:what,body:val("rv-body"),author:val("rv-author"),website:val("rv-website")}).then(function(){close();load();}).catch(function(e){b[1].disabled=false;error(e.message);});};}
function list(){var here=page(),rank=function(c){return (c.status==="resolved"?2:0)+(c.page===here?0:1);},items=state.comments.slice().sort(function(a,b){return rank(a)-rank(b);});var ul=el("ul");if(!items.length)ul.appendChild(el("li",{cls:"rv-quiet",text:W.noComments}));items.forEach(function(c){var li=el("li"),n=pinOf(c),head=el("div",{cls:"rv-quiet"});if(n>-1)head.appendChild(el("span",{cls:"rv-num",text:String(n+1)}));head.appendChild(document.createTextNode(c.page+(c.target?" · "+label(c):"")+(c.status==="resolved"?" · "+W.resolved:"")));li.appendChild(head);li.appendChild(el("div",{cls:"rv-text",text:c.body}));li.appendChild(el("div",{cls:"rv-quiet",text:"— "+c.author}));if(c.reply)li.appendChild(el("div",{cls:"rv-text",text:C.name+": "+c.reply}));if(c.status!=="resolved"){li.className="rv-go";li.onclick=function(){go(c);};}ul.appendChild(li);});open(W.commentsTitle,[ul,row([el("button",{type:"button",text:W.close})])]);panel.querySelector(".rv-row button").onclick=close;}
function approve(){var box=el("input",{id:"rv-agree",type:"checkbox"});var check=el("div",{cls:"rv-check"},[box,el("label",{"for":"rv-agree",text:C.statement})]);open(W.approveTitle,[el("p",{cls:"rv-quiet",text:W.approveNote}),field("rv-name",W.name,"text",remember("name")),field("rv-role",W.role,"text"),field("rv-email",W.email,"email"),check,trap(),row([el("button",{type:"button",text:W.cancel}),el("button",{type:"button",cls:"rv-main",text:W.approve})])]);var b=panel.querySelectorAll("button");b[0].onclick=close;b[1].onclick=function(){if(!box.checked){error(W.tick);return;}b[1].disabled=true;remember("name",val("rv-name"));send("/approval",{name:val("rv-name"),role:val("rv-role"),email:val("rv-email"),agree:true,lang:C.lang,website:val("rv-website")}).then(function(){var who=val("rv-name").trim().split(/\\s+/)[0];close();load();open(W.thanks+(who?", "+who:"")+"!",[el("p",{cls:"rv-big","aria-hidden":"true",text:"✓"}),el("p",{text:W.approved}),row([el("button",{type:"button",cls:"rv-main",text:W.close})])]);panel.querySelector("button").onclick=close;}).catch(function(e){b[1].disabled=false;error(e.message);});};}
function questions(){var qs=state.questions||[];var fields=qs.map(function(q,i){return field("rv-q"+i,q,"textarea");});open(W.questionsTitle,[el("p",{cls:"rv-quiet",text:W.questionsNote})].concat(fields,[field("rv-qname",W.yourName,"text",remember("name")),trap(),row([el("button",{type:"button",text:W.cancel}),el("button",{type:"button",cls:"rv-main",text:W.sendAnswers})])]));var b=panel.querySelectorAll(".rv-row button");b[0].onclick=close;b[1].onclick=function(){var answers=qs.map(function(q,i){return val("rv-q"+i);});if(!answers.some(function(x){return x.trim();})){error(W.answerOne);return;}b[1].disabled=true;remember("name",val("rv-qname"));send("/answers",{author:val("rv-qname"),answers:answers,website:val("rv-website")}).then(function(){close();state.questions=[];state.answered=true;open(W.thanks+"!",[el("p",{text:W.gotAnswers}),row([el("button",{type:"button",cls:"rv-main",text:W.close})])]);panel.querySelector("button").onclick=close;draw();}).catch(function(e){b[1].disabled=false;error(e.message);});};}
function setMode(on){mode=on;document.documentElement.style.cursor=on?"crosshair":"";if(!on&&hovered){hovered.classList.remove("rv-hover");hovered=null;}draw();}
var PICK="h1,h2,h3,h4,h5,h6,p,li,img,figure,blockquote,a,button,td,th,label,section";
var OWN="#rv-bar,#rv-panel,.rv-pins";
function pick(e){var t=e.target;if(!t||!t.closest||t.closest(OWN))return null;return t.closest(PICK);}
document.addEventListener("mouseover",function(e){if(!mode)return;var t=pick(e);if(hovered&&hovered!==t)hovered.classList.remove("rv-hover");hovered=t;if(t)t.classList.add("rv-hover");},true);
document.addEventListener("click",function(e){if(!mode)return;var t=pick(e);if(!t)return;e.preventDefault();e.stopPropagation();t.classList.remove("rv-hover");commentOn(t);},true);
document.addEventListener("keydown",function(e){if(e.key==="Escape"){if(mode)setMode(false);close();}});
var layer=el("div",{cls:"rv-pins"}),pinned=[],focused=null,current=-1,showPins=remember("pins")!=="off",queued=false;layer.style.setProperty("--rv",C.color);
function norm(x){return (x||"").replace(/\\s+/g," ").trim();}
function label(c){var t=norm(c.target),m=t.match(/^[a-z][a-z0-9]*: (.*)$/);return m?m[1]:t;}
function seen(e){return !e.closest("#rv-bar,#rv-panel,.rv-pins")&&e.getClientRects().length>0;}
function anchor(c){var t=norm(c.target),m=t.match(/^([a-z][a-z0-9]*): (.*)$/),words=(m?m[2]:t).slice(0,60).toLowerCase(),els=document.querySelectorAll(m?m[1]:"h1,h2,h3,h4");if(words)for(var i=0;i<els.length;i++){var w=norm(els[i].getAttribute("alt")||els[i].textContent).toLowerCase();if(w&&w.indexOf(words)===0&&seen(els[i]))return els[i];}var top=document.querySelectorAll("main h1,h1");for(var j=0;j<top.length;j++)if(seen(top[j]))return top[j];return document.querySelector("main")||document.body;}
function pinOf(c){for(var i=0;i<pinned.length;i++)if(pinned[i].c===c)return i;return -1;}
function place(){queued=false;var again=layer.childNodes.length>0;layer.textContent="";var here=page(),y=function(e){return e.getBoundingClientRect().top;};pinned=state.comments.filter(function(c){return c.page===here&&c.status!=="resolved";}).map(function(c,i){return {c:c,e:anchor(c),i:i};});pinned.sort(function(a,b){return (y(a.e)-y(b.e))||(a.i-b.i);});if(!showPins)return;var at=[],width=document.documentElement.clientWidth;pinned.forEach(function(p,n){var k=at.filter(function(e){return e===p.e;}).length;at.push(p.e);var r=p.e.getBoundingClientRect(),x=Math.max(4,Math.min(width-38,r.left+window.scrollX-36+k*34)),top=Math.max(4,r.top+window.scrollY-8);var b=el("button",{type:"button",cls:"rv-pin"+(n===current?" rv-on":""),text:String(n+1),"aria-label":W.commentTitle+" "+(n+1)+": "+label(p.c)});b.style.left=x+"px";b.style.top=top+"px";if(again)b.style.animationName="none";else b.style.animationDelay=Math.min(n*60,600)+"ms";b.onclick=function(e){e.preventDefault();e.stopPropagation();show(n);};layer.appendChild(b);});}
function later(){if(!queued){queued=true;requestAnimationFrame(place);}}
function unfocus(){if(focused)focused.classList.remove("rv-focus");focused=null;current=-1;var on=layer.querySelector(".rv-on");if(on)on.classList.remove("rv-on");}
function show(n){var p=pinned[n];if(!p)return;var quiet=window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;var prev=el("button",{type:"button",text:"‹ "+W.previous}),next=el("button",{type:"button",text:W.next+" ›"}),done=el("button",{type:"button",cls:"rv-main",text:W.close});prev.disabled=n===0;next.disabled=n===pinned.length-1;var kids=[el("p",{cls:"rv-quiet",text:(n+1)+" / "+pinned.length+" · "+p.c.author}),el("div",{cls:"rv-text",text:p.c.body})];if(p.c.reply)kids.push(el("p",{cls:"rv-text",text:C.name+": "+p.c.reply}));kids.push(row([prev,next,done]));open(label(p.c)||W.commentTitle,kids);prev.onclick=function(){show(n-1);};next.onclick=function(){show(n+1);};done.onclick=close;current=n;focused=p.e;p.e.classList.add("rv-focus");var b=layer.children[n];if(b)b.classList.add("rv-on");panel.className="rv-note";var r=p.e.getBoundingClientRect(),narrow=window.innerWidth<700,to=r.top+window.scrollY-(narrow?96:Math.max(96,window.innerHeight/2-r.height/2));window.scrollTo({top:Math.max(0,to),behavior:quiet?"auto":"smooth"});}
function go(c){var n=pinOf(c);if(n>-1){show(n);return;}remember("open",c.page+"\\n"+c.target+"\\n"+c.at);location.href=prefix+c.page;}
function reopen(){var want=remember("open");if(!want)return;remember("open","");pinned.forEach(function(p,n){if(p.c.page+"\\n"+p.c.target+"\\n"+p.c.at===want)show(n);});}
document.body.appendChild(layer);window.addEventListener("resize",later);window.addEventListener("load",later);if(window.ResizeObserver)new ResizeObserver(later).observe(document.body);
function draw(){bar.textContent="";bar.appendChild(el("span",{cls:"rv-brand",text:C.name}));var c=el("button",{type:"button","aria-pressed":String(mode),text:mode?W.clickPart:W.comment});c.onclick=function(){close();setMode(!mode);};bar.appendChild(c);var n=state.comments.filter(function(x){return x.status!=="resolved";}).length,l=el("button",{type:"button",text:W.comments+" ("+n+")"});l.onclick=list;bar.appendChild(l);if(pinned.length||state.comments.some(function(x){return x.page===page()&&x.status!=="resolved";})){var t=el("button",{type:"button","aria-pressed":String(showPins),text:showPins?W.hidePins:W.showPins});t.onclick=function(){showPins=!showPins;remember("pins",showPins?"on":"off");close();place();draw();};bar.appendChild(t);}if(state.questions&&state.questions.length){var q=el("button",{type:"button",text:W.questions+" ("+state.questions.length+")"});q.onclick=questions;bar.appendChild(q);}if(state.approval){bar.appendChild(el("span",{cls:"rv-ok",text:W.approvedBy+" "+state.approval.name}));}else if(C.draft){bar.appendChild(el("span",{cls:"rv-draft",text:W.draft}));}else{var a=el("button",{type:"button",cls:"rv-main",text:W.approve});a.style.background=C.color;a.style.color="#fff";a.onclick=approve;bar.appendChild(a);}}
function welcome(){if(remember("welcomed")||state.approval)return;remember("welcomed","1");open(W.welcomeTitle,[el("p",{text:W.welcome1}),el("p",{text:C.draft?W.welcomeDraft:W.welcome2}),row([el("button",{type:"button",cls:"rv-main",text:W.start})])]);panel.querySelector("button").onclick=close;}
document.body.appendChild(bar);draw();load().then(function(){place();welcome();reopen();});
})();`;

/** Every word the bar shows, in each language a site can have. */
export const BAR_WORDS: Record<ReviewLanguage, Record<string, string>> = {
  fi: {
    region: "Tarkastus", failed: "Jokin meni pieleen. Yrittäkää uudelleen.", tooMany: "Liian monta viestiä lyhyessä ajassa. Yrittäkää myöhemmin uudelleen.", already: "Tämä on jo tehty.",
    badcomments: "Kirjoittakaa kommentti ja nimenne.", badapproval: "Kirjoittakaa nimenne ja sähköpostinne ja rastittakaa hyväksyntä.", badanswers: "Vastatkaa ainakin yhteen kysymykseen ja kirjoittakaa nimenne.",
    commentTitle: "Kommentti", onPage: "Sivulla", whatChange: "Mitä pitäisi muuttaa?", yourName: "Nimenne", cancel: "Peruuta", send: "Lähetä",
    noComments: "Ei vielä kommentteja.", resolved: "Korjattu", commentsTitle: "Kommentit", close: "Sulje",
    approveTitle: "Hyväksy verkkosivusto", approveNote: "Hyväksyntä koskee juuri tätä versiota. Myöhemmät muutokset vaativat uuden hyväksynnän.", name: "Nimi", role: "Rooli", email: "Sähköposti", approve: "Hyväksy",
    tick: "Rastittakaa hyväksyntä.", thanks: "Kiitos", approved: "Verkkosivusto on hyväksytty. Olemme yhteydessä, kun se on julkaistu.",
    questionsTitle: "Muutama kysymys meiltä", questionsNote: "Vastatkaa siihen, mihin haluatte, omin sanoin. Vastaukset auttavat meitä kertomaan teistä sivuilla.", sendAnswers: "Lähetä vastaukset", answerOne: "Vastatkaa ainakin yhteen kysymykseen.", gotAnswers: "Saimme vastauksenne.",
    clickPart: "Klikatkaa kohtaa", comment: "Kommentoi", comments: "Kommentit", questions: "Kysymyksiä teille", approvedBy: "Hyväksynyt",
    welcomeTitle: "Tervetuloa", welcome1: "Tämä on uusien verkkosivujenne esikatselu. Klikkailkaa ympäriinsä kuin kävijä.", welcome2: "Jos haluatte muuttaa jotain, painakaa Kommentoi ja klikatkaa kohtaa, jota muutos koskee. Kun olette tyytyväisiä, painakaa Hyväksy.", start: "Aloitetaan",
    previous: "Edellinen", next: "Seuraava", showPins: "Näytä merkinnät", hidePins: "Piilota merkinnät",
    draft: "Luonnos", welcomeDraft: "Tämä on luonnos. Jos haluatte muuttaa jotain, painakaa Kommentoi ja klikatkaa kohtaa, jota muutos koskee. Valmiin version hyväksytte myöhemmin.",
  },
  sv: {
    region: "Granskning", failed: "Något gick fel. Försök igen.", tooMany: "För många meddelanden på kort tid. Försök igen senare.", already: "Det här är redan gjort.",
    badcomments: "Skriv en kommentar och ditt namn.", badapproval: "Skriv ditt namn och din e-post, och kryssa i godkännandet.", badanswers: "Svara på minst en fråga och skriv ditt namn.",
    commentTitle: "Kommentar", onPage: "På sidan", whatChange: "Vad ska ändras?", yourName: "Ditt namn", cancel: "Avbryt", send: "Skicka",
    noComments: "Inga kommentarer ännu.", resolved: "Löst", commentsTitle: "Kommentarer", close: "Stäng",
    approveTitle: "Godkänn webbplatsen", approveNote: "Godkännandet gäller exakt den här versionen. Ändringar efteråt kräver ett nytt godkännande.", name: "Namn", role: "Roll", email: "E-post", approve: "Godkänn",
    tick: "Kryssa i godkännandet.", thanks: "Tack", approved: "Webbplatsen är godkänd. Vi hör av oss när den är publicerad.",
    questionsTitle: "Några frågor från oss", questionsNote: "Svara på det ni vill, i era egna ord. Svaren hjälper oss att berätta om er på sidan.", sendAnswers: "Skicka svaren", answerOne: "Svara på minst en fråga.", gotAnswers: "Vi har fått era svar.",
    clickPart: "Klicka på något", comment: "Kommentera", comments: "Kommentarer", questions: "Frågor till er", approvedBy: "Godkänd av",
    welcomeTitle: "Välkommen", welcome1: "Det här är ett förhandsutkast av er nya webbplats. Klicka runt som en besökare.", welcome2: "Vill ni ändra något: tryck på Kommentera och klicka på det som ska ändras. När ni är nöjda: tryck på Godkänn.", start: "Kom igång",
    previous: "Föregående", next: "Nästa", showPins: "Visa markeringar", hidePins: "Dölj markeringar",
    draft: "Utkast", welcomeDraft: "Det här är ett utkast. Vill ni ändra något: tryck på Kommentera och klicka på det som ska ändras. Den färdiga versionen godkänner ni senare.",
  },
  en: {
    region: "Review", failed: "Something went wrong. Please try again.", tooMany: "Too many messages in a short time. Please try again later.", already: "This is already done.",
    badcomments: "Write a comment and your name.", badapproval: "Write your name and e-mail, and tick the approval.", badanswers: "Answer at least one question, and write your name.",
    commentTitle: "Comment", onPage: "On the page", whatChange: "What should change?", yourName: "Your name", cancel: "Cancel", send: "Send",
    noComments: "No comments yet.", resolved: "Resolved", commentsTitle: "Comments", close: "Close",
    approveTitle: "Approve the website", approveNote: "The approval covers exactly this version. Later changes need a new approval.", name: "Name", role: "Role", email: "E-mail", approve: "Approve",
    tick: "Tick the approval.", thanks: "Thank you", approved: "The website is approved. We will be in touch when it is live.",
    questionsTitle: "A few questions from us", questionsNote: "Answer what you like, in your own words. Your answers help us tell your story on the site.", sendAnswers: "Send the answers", answerOne: "Answer at least one question.", gotAnswers: "We have your answers.",
    clickPart: "Click a part", comment: "Comment", comments: "Comments", questions: "Questions for you", approvedBy: "Approved by",
    welcomeTitle: "Welcome", welcome1: "This is a preview of your new website. Click around as a visitor would.", welcome2: "To change something, press Comment and click the part it is about. When you are happy, press Approve.", start: "Start",
    previous: "Previous", next: "Next", showPins: "Show markers", hidePins: "Hide markers",
    draft: "Draft", welcomeDraft: "This is a draft. To change something, press Comment and click the part it is about. You approve the finished version later.",
  },
};

/** The site's language from its page, as the build wrote it in <html lang>. Swedish when it is missing or unknown. */
export function pageLanguage(html: string): ReviewLanguage {
  const lang = html.match(/<html[^>]*\slang="([a-z]{2})/i)?.[1]?.toLowerCase();
  return lang === "fi" || lang === "en" ? lang : "sv";
}

/** The bar's markup for one link, to add before </body>, in the site's language. On a draft it takes comments and answers, never an approval. */
export function reviewBar(token: string, brand: ShownBrand, lang: ReviewLanguage = "sv", draft = false): string {
  const config = JSON.stringify({ token, lang, draft, name: brand.name, color: /^#[0-9A-Fa-f]{6}$/.test(brand.color) ? brand.color : "#1F2A37", statement: APPROVAL_STATEMENTS[lang], words: BAR_WORDS[lang] }).replace(/</g, "\\u003c");
  // A function, so $', $` and $& in a name stay words: a replacement string would read them as parts of the script.
  return `<style>${STYLE}</style><script>${SCRIPT.replace("CONFIG", () => config)}</script>`;
}

/** The page with the review bar added before its closing body tag (or at the end). */
export function withReviewBar(html: string, bar: string): string {
  const at = html.lastIndexOf("</body>");
  return at === -1 ? html + bar : html.slice(0, at) + bar + html.slice(at);
}
