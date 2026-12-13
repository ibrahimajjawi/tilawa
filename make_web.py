"""Turn the Claude artifact's index.html into the website version (GitHub Pages + GitHub sync).
Run: python3 make_web.py SRC_INDEX OUT_INDEX"""
import sys
src, out = sys.argv[1], sys.argv[2]
s = open(src, encoding="utf-8").read()

def rep(old, new, count=1):
    global s
    assert s.count(old) == count, (old[:80], s.count(old))
    s = s.replace(old, new)

# 1) Home Screen app
rep('<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n'
    '<meta name="apple-mobile-web-app-capable" content="yes">\n<meta name="mobile-web-app-capable" content="yes">\n'
    '<meta name="apple-mobile-web-app-title" content="التسميع">\n<meta name="theme-color" content="#0f5c45">\n'
    '<link rel="manifest" href="manifest.json">\n<link rel="apple-touch-icon" href="icon-180.png">')

# 2) phone (Apple) recognizer: general rules seen in the iPhone tests (Dec 13 2026)
rep('if(h===t)return true;',
    'if(h===t)return true;\n'
    ' /* the iPhone recognizer: ذ ظ ض ز sound alike to it (تُنذِرْهُمْ → «تنظرهم») */\n'
    ' {const zz=x=>x.replace(/[ذظض]/g,"ز");if(t.length>=3&&zz(h)===zz(t))return true}\n'
    ' /* it drops the final م of «ـهم» (عَلَيْهِمْ → «عليه») and slips a ت in before an attached pronoun (فَزَادَهُمُ → «فزادتهم») */\n'
    ' if(t.length>=5&&/هم$/.test(t)&&h===t.slice(0,-1))return true;\n'
    ' if(t.length>=4&&/(هم|ها|كم)$/.test(t)&&h===t.slice(0,-2)+"ت"+t.slice(-2))return true;')

# 3) Arabic voice commands (words that never occur in the Quran), next to the English ones
rep('function isCmd(ar,raw){const r=String(raw).replace(/[ً-ٟ]/g,"");const tail=r.split(/\\s+/).slice(-8).join(" ");',
    'function isCmd(ar,raw){const r=String(raw).replace(/[ً-ٟ]/g,"");const tail=r.split(/\\s+/).slice(-8).join(" ");\n'
    ' /* Arabic commands (none of these words is in the Quran): صحيح، البداية، ساعدني / تلميح، كرّر، التالية */\n'
    ' {const A=" "+split(tail).join(" ")+" ";if(/ صحيح /.test(A))return "ok";if(/ (ال)?بدايه /.test(A))return "beg";if(/ (ساعدني|تلميح) /.test(A))return "hint";if(/ كرر /.test(A))return "rep";if(/ (ال)?تالي(ه)? /.test(A))return "next"}')

# 4) reciter audio: one <audio> element with .m4a files (starts at once on the iPhone, plays with the silent switch on)
rep('  for(const [k,off,dur] of plan){const buf=await pageBuf(k);\n',
    '  for(const [k,off,dur] of plan){await playPiece(k,off,dur);continue;const buf=await pageBuf(k);\n')
rep('ignore=true;ignLen=0;try{speechSynthesis.cancel()}catch(_){}try{ASRC&&ASRC.stop()}catch(_){}',
    'ignore=true;ignLen=0;try{speechSynthesis.cancel()}catch(_){}try{ASRC&&ASRC.stop()}catch(_){}try{AEL&&AEL.pause()}catch(_){}')
rep('async function pageBuf(p){',
    '/* the website plays the recitation with an audio element: au/NNN.m4a (same timings as the .webm files) */\n'
    'let AEL=null,AELk=0,AELok=false;\n'
    'function aelUnlock(){if(AELok)return;try{AEL=AEL||new Audio();AEL.preload="auto";AEL.muted=true;if(!AELk){AEL.src="au/001.m4a";AELk=1}const p=AEL.play();if(p&&p.then)p.then(()=>{AEL.pause();AEL.muted=false;AELok=true},()=>{AEL.muted=false})}catch(e){}}\n'
    'function playPiece(k,off,dur){return new Promise((res,rej)=>{if(!AEL){AEL=new Audio();AEL.preload="auto"}AEL.muted=false;let fin=false,iv=0,to=0;\n'
    ' const end=ok=>{if(fin)return;fin=true;clearInterval(iv);clearTimeout(to);try{AEL.pause()}catch(_){}AEL.onerror=null;ok===false?rej(0):res()};\n'
    ' AEL.onerror=()=>end(false);\n'
    ' const go=()=>{try{AEL.currentTime=off}catch(_){}const p=AEL.play();if(p&&p.catch)p.catch(()=>end(false));iv=setInterval(()=>{if(AEL.currentTime>=off+dur-.03)end()},25);to=setTimeout(()=>end(),(dur+6)*1000)};\n'
    ' if(AELk!==k){AELk=k;AEL.src="au/"+String(k).padStart(3,"0")+".m4a";AEL.addEventListener("loadedmetadata",go,{once:true});AEL.load()}else if(AEL.readyState>=1)go();else AEL.addEventListener("loadedmetadata",go,{once:true})})}\n'
    'async function pageBuf(p){')
rep('function start(){wake(true);', 'function start(){wake(true);audioUnlock();aelUnlock();')

# 5) sync: the private GitHub folder ibrahimajjawi/tilawa-data (progress.json) in place of the Claude account
rep('/* sync to the Claude account */\n'
    '(async()=>{try{const c=window.claude;if(!c||!c.use)return;const db=await c.use("db"),user=await c.use("user");if(!db||!user)return;\n'
    ' const id=await user.id(),col=db.collection("data/users/"+id);srRef=col.doc("tilawa-srs-v1");bakRef=k=>col.doc("tilawa-srs-bak"+k);srStart()}catch(e){}})();',
    r'''/* sync through your private GitHub folder (ibrahimajjawi/tilawa-data, file progress.json). Every save is a new version there, so the history is the backup.
   The key is pasted once on each device and stays only on that device. */
const GH={api:"https://api.github.com/repos/ibrahimajjawi/tilawa-data/contents/progress.json"};let GHSHA=null;
function ghTok(){try{return localStorage.getItem("tilawa-gh")||""}catch(e){return""}}
const b64e=x=>{const b=new TextEncoder().encode(x);let s="";for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode.apply(null,b.subarray(i,i+8192));return btoa(s)};
const b64d=x=>new TextDecoder().decode(Uint8Array.from(atob(String(x).replace(/\s/g,"")),c=>c.charCodeAt(0)));
function ghReq(method,body){return fetch(GH.api+(method==="GET"?"?t="+Date.now():""),{method,cache:"no-store",headers:Object.assign({Authorization:"Bearer "+ghTok(),Accept:"application/vnd.github+json"},body?{"Content-Type":"application/json"}:{}),body:body?JSON.stringify(body):undefined})}
function ghErr(r){const e=new Error("github "+r.status);e.status=r.status;return e}
const ghRef={async get(){const r=await ghReq("GET");if(r.status===404){GHSHA=null;return null}if(!r.ok)throw ghErr(r);const j=await r.json();GHSHA=j.sha;return{s:b64d(j.content)}},
 async set(d){const put=s=>ghReq("PUT",Object.assign({message:"progress "+new Date().toISOString().slice(0,16),content:b64e(s)},GHSHA?{sha:GHSHA}:{}));
  let r=await put(d.s);
  /* changed on the other device since this one read it: read and merge again, then save the merged copy */
  if(r.status===409||r.status===422){await pull();r=await put(JSON.stringify(SR))}
  if(!r.ok)throw ghErr(r);const j=await r.json();GHSHA=j.content&&j.content.sha;ghState("ok")}};
function ghState(k,extra){const m={ok:"المراجعة متزامنة عبر مجلدك الخاص على GitHub، فتظهر على الجوال والحاسوب.",bad:"مفتاح GitHub غير صالح أو انتهت مدته؛ اضغط «إعداد المزامنة» وألصق مفتاحًا جديدًا.",off:"التقدّم محفوظ على هذا الجهاز فقط. اضغط «إعداد المزامنة» لربطه بالجوال والحاسوب.",err:"تعذّرت المزامنة الآن، وسأعيد المحاولة؛ تقدّمك محفوظ على الجهاز."};
 const el=$("sync");if(el)el.textContent=m[k]+(extra||"");const b=$("ghbar");if(b)b.hidden=k==="ok"}
function ghStart(){if(!ghTok()){ghState("off");return}srRef=ghRef;bakRef=null;srReady=false;srStart()}
setTimeout(ghStart,0);
''')
rep('$("sync").textContent="المراجعة محفوظة في حسابك، فتظهر على الجوال والحاسوب."',
    'ghState("ok")')

# sync setup panel + one-time import, under the sync line in the review panel
rep('<div class="small" id="sync">التقدّم محفوظ على هذا الجهاز فقط.</div>',
    '<div class="small" id="sync">التقدّم محفوظ على هذا الجهاز فقط.</div>\n'
    ' <button class="btn" id="ghOpen" type="button">إعداد المزامنة</button>\n'
    ' <div id="ghbox" hidden style="border:1px solid #ccc5;border-radius:12px;padding:10px;margin:8px 0">\n'
    '  <div class="small">للمزامنة بين الجوال والحاسوب: الصق «مفتاح GitHub» هنا مرة واحدة على كل جهاز. يبقى المفتاح على هذا الجهاز وحده.</div>\n'
    '  <input id="ghTok" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" dir="ltr" placeholder="github_pat_…" style="width:100%;font-size:16px;padding:8px;margin:6px 0;box-sizing:border-box">\n'
    '  <div class="row"><button class="btn" id="ghSave" type="button">حفظ وتجربة</button> <button class="btn" id="ghForget" type="button">حذف المفتاح من هذا الجهاز</button></div>\n'
    '  <div class="small" id="ghMsg"></div>\n'
    '  <h4>نقل تقدّمك من نسخة Claude (مرة واحدة)</h4>\n'
    '  <textarea id="ghImp" rows="3" dir="ltr" placeholder="الصق هنا ما نسخته بزر «انسخ تقدّمي» في التطبيق داخل Claude" style="width:100%;font-size:16px;box-sizing:border-box"></textarea>\n'
    '  <button class="btn" id="ghImpBtn" type="button">استيراد ودمج</button> <span class="small" id="ghImpMsg"></span>\n'
    ' </div>')

# handlers (placed with the other sync code)
rep('setTimeout(ghStart,0);\n',
    'setTimeout(ghStart,0);\n'
    r'''$("ghOpen").onclick=()=>{const b=$("ghbox");b.hidden=!b.hidden};
$("ghSave").onclick=async()=>{const v=$("ghTok").value.trim();if(!v){$("ghMsg").textContent="الصق المفتاح أولًا.";return}
 try{localStorage.setItem("tilawa-gh",v)}catch(e){$("ghMsg").textContent="تعذّر حفظ المفتاح على هذا الجهاز.";return}
 $("ghMsg").textContent="أجرّب الاتصال…";let r;try{r=await ghReq("GET")}catch(e){$("ghMsg").textContent="لا اتصال بالإنترنت أو أن GitHub محجوب (أضف api.github.com إلى المواقع المسموحة).";return}
 if(r.ok||r.status===404){$("ghMsg").textContent="تمّ: المزامنة تعمل على هذا الجهاز.";$("ghTok").value="";ghStart()}
 else{try{localStorage.removeItem("tilawa-gh")}catch(e){}$("ghMsg").textContent=r.status===401?"المفتاح غير صحيح، انسخه كاملًا مرة أخرى.":"المفتاح لا يصل إلى مجلد tilawa-data (رمز "+r.status+")."}};
$("ghForget").onclick=()=>{try{localStorage.removeItem("tilawa-gh")}catch(e){}srRef=null;srReady=false;ghState("off");$("ghMsg").textContent="حُذف المفتاح من هذا الجهاز."};
$("ghImpBtn").onclick=()=>{let d;try{d=JSON.parse($("ghImp").value.trim());if(d&&typeof d.s==="string")d=JSON.parse(d.s)}catch(e){$("ghImpMsg").textContent="النص المنسوخ غير كامل؛ انسخه مرة أخرى.";return}
 if(!d||!d.cards){$("ghImpMsg").textContent="هذا ليس تقدّم التطبيق.";return}
 SR=merge(SR,d);try{localStorage.setItem("tilawa-srs-v1",JSON.stringify(SR))}catch(e){}srSave();if(PN.length){srsUI();chips()}
 $("ghImp").value="";$("ghImpMsg").textContent="تمّ الدمج: "+AR(Object.keys(SR.cards).length)+" صفحة في المراجعة."};
/* a reminder at the top while this device is not linked */
{const b=document.createElement("div");b.id="ghbar";b.hidden=!!ghTok();b.style.cssText="background:#0f5c45;color:#fff;padding:8px 12px;text-align:center;cursor:pointer;font-size:15px";
 b.textContent="المزامنة غير مفعّلة على هذا الجهاز — اضغط هنا لإعدادها";b.onclick=()=>{$("srs").open=true;$("ghbox").hidden=false;$("ghbox").scrollIntoView({block:"center"})};document.body.prepend(b)}
''')


# 6) a refusal (bad key) or a network problem shows on the sync line instead of failing silently
rep('backup()}).catch(()=>{}).finally(()=>{srSaving=false;', 'backup()}).catch(e=>{ghState(e&&e.status===401?"bad":"err")}).finally(()=>{srSaving=false;')
rep('ghState("ok")}).catch(()=>{})}', 'ghState("ok")}).catch(e=>{ghState(e&&e.status===401?"bad":"err")})}')
open(out, "w", encoding="utf-8").write(s)
print("ok", len(s))
