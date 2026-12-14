/* Quran-trained recognizer (Tarteel's whisper-base-ar-quran) running on the phone.
   QASR.start({partial, final, started, status, fail}) must be called straight from a tap:
   iPhone Safari only runs audio that was started inside the tap, before any await.
   partial(text) = words of the phrase being recited so far; final(text) = the phrase, once you pause.
   Facts behind the choices are in the project notes (tilawa-asr-notes.md). */
(function(){
/* model size: "base" = accurate (default), "tiny" = fast (a quarter the size, a few more one-letter slips) */
let MODEL=(()=>{try{return localStorage.getItem("tilawa-qsize")==="tiny"?"tiny":"base"}catch(e){return "base"}})();
const BASE=new URL("asr/",document.baseURI).href,SR=16000,SPLIT={"decoder_model_merged_q4.onnx":123444346};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const timed=(p,ms)=>Promise.race([p,sleep(ms).then(()=>{throw new Error("انتهى الوقت")})]);
let asr=null,loading=null,dev="",err="",CHECKMS=0,ctx=null,src=null,proc=null,stream=null,live=0;
const BUF=new Float32Array(SR*900);let N=0,rms=[];

let PT=[];/* recent pass times (ms) */
async function run(a){const g={max_new_tokens:Math.min(440,Math.ceil(a.length/SR*7)+6)},t0=performance.now();let r;
  try{r=(await asr(a,{...g,language:"arabic",task:"transcribe"})).text}catch(e){r=(await asr(a,g)).text}
  PT.push(performance.now()-t0);if(PT.length>30)PT.shift();return r}
/* a known verse (78:31 «إن للمتقين مفازا») must come out right, or that engine is not used */
async function selfCheck(){const b=new DataView(await (await fetch(BASE+"check.wav")).arrayBuffer());let o=12;
  while(String.fromCharCode(b.getUint8(o),b.getUint8(o+1),b.getUint8(o+2),b.getUint8(o+3))!=="data")o+=8+b.getUint32(o+4,true);
  const n=b.getUint32(o+4,true)/2,a=new Float32Array(n);for(let i=0;i<n;i++)a[i]=b.getInt16(o+8+2*i,true)/32768;
  const t=(await run(a)).replace(/[ً-ٰٟ]/g,"");return t.includes("مفاز")&&t.includes("للمتقين")}

/* downloads the model once (the browser keeps it), then checks it on the known verse */
function load(prog){if(asr)return Promise.resolve();if(loading)return loading;
 loading=(async()=>{const {pipeline,env}=await import(BASE+"lib/transformers.min.js");
  env.allowRemoteModels=false;env.allowLocalModels=true;env.localModelPath=BASE+"models/";env.backends.onnx.wasm.wasmPaths=BASE+"lib/";env.backends.onnx.wasm.proxy=true;
  /* the same store the library uses by itself (nothing already downloaded is fetched again), plus: a file over GitHub's 100 MB limit is kept in two halves and joined on first download */
  env.useBrowserCache=false;env.useCustomCache=true;
  env.customCache={async match(k){const c=await caches.open("transformers-cache");const r=await c.match(k);if(r||!/decoder_model_merged_q4\.onnx$/.test(String(k)))return r;
      const parts=[];let got=0;const tot=Number(SPLIT[String(k).split("/").pop()]||0);
      for(const p of [".part1",".part2"]){const res=await fetch(k+p);if(!res.ok)throw new Error("missing "+p);const rd=res.body.getReader();for(;;){const{done,value}=await rd.read();if(done)break;parts.push(value);got+=value.length;prog&&tot&&prog(got,tot)}}
      const blob=new Blob(parts);await c.put(k,new Response(blob,{headers:{"content-length":String(blob.size)}}));return c.match(k)},
    async put(k,r){const c=await caches.open("transformers-cache");await c.put(k,r)}};
  const pr={};const cb=p=>{if(p.status==="progress"&&p.total){pr[p.file]=[p.loaded,p.total];let a=0,b=0;for(const[x,y]of Object.values(pr)){a+=x;b+=y}prog&&prog(a,b)}};
  let ad=null;try{ad=navigator.gpu&&await timed(navigator.gpu.requestAdapter(),3000)}catch(e){}
  /* engines to try, fastest first (the one that worked last time is remembered, so a slower phone doesn't re-download every time):
     gpu2 = whole model on the graphics chip (audio half full precision, text half 4-bit with a half-precision word table);
     gpu1 = audio half on the graphics chip, text half on the processor. 8-bit on the graphics chip gives junk on iPhone. */
  const CFG={gpu2:{dtype:{encoder_model:"fp32",decoder_model_merged:"q4"},device:"webgpu"},
             gpu1:{dtype:{encoder_model:"fp32",decoder_model_merged:"q8"},device:{encoder_model:"webgpu",decoder_model_merged:"wasm"}}};
  let pref="";try{pref=localStorage.getItem("qasr-cfg-"+MODEL)||"";if(!localStorage.getItem("qasr-unpin1")){localStorage.removeItem("qasr-cfg-tiny");localStorage.removeItem("qasr-cfg-base");localStorage.setItem("qasr-unpin1","1");pref=""}}catch(e){}
  /* gpu2 crashed Safari on his iPhone (Dec 14: "A problem repeatedly occurred") — too much memory with both halves on the graphics chip. Not used; its downloaded file is deleted. */
  try{const c=await caches.open("transformers-cache");for(const r of await c.keys())if(/decoder_model_merged_q4\.onnx/.test(r.url))await c.delete(r)}catch(e){}
  if(pref==="gpu2")pref="";
  const order=ad?(pref==="wasm"?[]:["gpu1"]):[];
  for(const k of order){try{asr=await timed(pipeline("automatic-speech-recognition",MODEL,{...CFG[k],progress_callback:cb}),240000);
      /* right words on a known verse, twice; the second time also says how fast it is */
      const ck=(async()=>{if(!await selfCheck())return false;const t=performance.now();const ok=await selfCheck();return ok?performance.now()-t:false})();let res;
      try{res=await timed(ck,120000)}catch(e){res=false;await ck.catch(()=>{});err="بطيء"}
      if(res&&(k!=="gpu2"||res<1300)){dev="WebGPU";CHECKMS=Math.round(res);try{localStorage.setItem("qasr-cfg-"+MODEL,k)}catch(e){}break}
      try{await asr.dispose()}catch(e){}asr=null;err=err||(res?"أبطأ ("+Math.round(res)+" ms)":"نتيجة خاطئة")+" في "+k}
    catch(e){asr=null;err=String(e&&e.message||e).slice(0,80)}}
  if(!asr){asr=await pipeline("automatic-speech-recognition",MODEL,{dtype:{encoder_model:"q8",decoder_model_merged:"q8"},device:"wasm",progress_callback:cb});dev="WASM";/* remember the slow engine only if the graphics chip gave wrong words, never because it was slow once (first start compiles, or memory is still being freed) */if(ad&&!/بطيء|وقت/.test(err))try{localStorage.setItem("qasr-cfg-"+MODEL,"wasm")}catch(e){}}
 })();
 loading.catch(()=>{loading=null});return loading}

function stopMic(){try{proc&&proc.disconnect();src&&src.disconnect()}catch(e){}try{stream&&stream.getTracks().forEach(t=>t.stop())}catch(e){}try{ctx&&ctx.close()}catch(e){}proc=src=stream=ctx=null}
async function mic(){stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
 if(!ctx||ctx.state==="closed")ctx=new (window.AudioContext||window.webkitAudioContext)();try{await ctx.resume()}catch(e){}
 src=ctx.createMediaStreamSource(stream);proc=ctx.createScriptProcessor(4096,1,1);const r=ctx.sampleRate/SR;let carry=0;N=0;rms=[];
 proc.onaudioprocess=e=>{const x=e.inputBuffer.getChannelData(0);let s=0;for(let i=0;i<x.length;i++)s+=x[i]*x[i];
  let p=carry;while(p<x.length&&N<BUF.length){const i=Math.floor(p),f=p-i,b=i+1<x.length?x[i+1]:x[i];BUF[N++]=x[i]*(1-f)+b*f;p+=r}carry=p-x.length;
  rms.push([N,Math.sqrt(s/x.length)]);if(rms.length>4000)rms.splice(0,1000);if(N>=BUF.length-SR*30){/* 15 min: start the buffer over */BUF.copyWithin(0,N-SR*30,N);const d=N-SR*30;N=SR*30;rms=rms.map(([n,v])=>[n-d,v]).filter(([n])=>n>0);SEG=Math.max(0,SEG-d)}};
 src.connect(proc);proc.connect(ctx.destination)}
/* quiet = under 8% of the loud level of this recording */
function quietLevel(){const v=rms.map(x=>x[1]).sort((a,b)=>a-b);return Math.max(0.004,(v[Math.floor(v.length*0.9)]||0)*0.08)}
/* the latest pause (≥0.28 s of quiet) at least 2 s into the phrase: [start, end] */
function lastPause(seg,end){if(rms.length<10)return null;const th=quietLevel();let best=null,run_=null;
 for(const[n,r]of rms){if(n<=seg+2*SR||n>end)continue;if(r<th){if(!run_)run_=[n,n];run_[1]=n}else{if(run_&&run_[1]-run_[0]>=0.28*SR)best=run_;run_=null}}return best}
/* how much real speech (well above the quiet level) is in [a, b), in seconds: the model invents Quran words for silence or a beep («والمؤمنين») */
function voiced(a,b){const th=Math.max(0.01,quietLevel()*3);let v=0,prev=null;for(const[n,r]of rms){if(prev!==null&&n>a&&n<=b&&r>th)v+=n-prev;prev=n}return v/SR}
function tailQuiet(end){const th=quietLevel();let q=0;for(let k=rms.length-1;k>=0&&rms[k][0]>end-SR;k--){if(rms[k][1]<th)q=end-rms[k][0];else break}return q/SR}
const words=t=>t.trim().split(/\s+/).filter(Boolean);
const nw=w=>w.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g,"").replace(/[أإآٱ]/g,"ا").replace(/ة/g,"ه").replace(/ى/g,"ي").replace(/[ؤ]/g,"و").replace(/[ئ]/g,"ي").replace(/ء/g,"");
function lev(a,b){const d=[];for(let i=0;i<=a.length;i++){d[i]=[i];for(let j=1;j<=b.length;j++)d[i][j]=i?Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1)):j}return d[a.length][b.length]}
const near=(a,b)=>{a=nw(a);b=nw(b);return a===b||(a.length>=4&&b.length>=4&&lev(a,b)<=1)};
/* a stretch that starts a little before a forced cut hears again the last words already passed on: drop them (allowing up to two garbled words at the very start, which began mid-word) */
function dedupe(w,tail){if(!tail.length)return w;for(const off of [0,1,2])for(let k=Math.min(4,tail.length,w.length-off);k>=1;k--){let ok=true;for(let i=0;i<k;i++)if(!near(w[off+i],tail[tail.length-k+i])){ok=false;break}if(ok)return w.slice(off+k)}return w}
let SEG=0,GEN=0;
/* the softest moment between words in [a, b): even connected recitation dips there. Returns a sample index, or 0 if nothing dips under 30% of the loud level */
function softDip(a,b){const v=rms.map(x=>x[1]).sort((x,y)=>x-y),loud=v[Math.floor(v.length*0.9)]||0,th=loud*0.3;let best=0,br=1e9;
 for(const[n,r]of rms)if(n>a&&n<b&&r<th&&r<=br){br=r;best=n}return best}
async function loop(id,cb){SEG=N+Math.round(0.6*SR);/* skip the start beep */let last="",idx=0,tail=[];const SOFT=7,HARD=16,OVL=Math.round(2.2*SR);
 while(live===id){const end=N,len=(end-SEG)/SR;if(len<1){await sleep(120);continue}
  if(voiced(SEG,end)<0.3){/* nothing said yet: don't ask the model, and let long silence go */if(len>6)SEG=end-2*SR;await sleep(150);continue}
  /* where to end this phrase: at your pause; after 7 s without one, at the softest moment between two words; only after 16 s, anywhere */
  const pz=lastPause(SEG,end);let cut=0,forced=false;
  if(pz)cut=Math.round((pz[0]+pz[1])/2);
  else if(len>=SOFT)cut=softDip(SEG+3*SR,end-Math.round(0.5*SR));
  if(!cut&&len>=HARD){forced=true;let qr=1e9;cut=end;for(const[n,r]of rms)if(n>end-3*SR&&n<=end&&r<qr){qr=r;cut=n}}
  if(cut){const g=GEN,sp=voiced(SEG,cut)>=0.3;let w=sp?dedupe(words(await run(BUF.slice(SEG,cut))),tail):[];if(live!==id)return;if(g!==GEN)continue;
   /* a forced cut can split a word: drop the half-heard last word and start the next stretch 2.2 s earlier (rare: only after 16 s with no dip at all) */
   if(forced){if(w.length>1)w=w.slice(0,-1);SEG=Math.max(SEG,cut-OVL);tail=w.slice(-4)}else{SEG=cut;tail=[]}
   last="";if(w.length)cb.final(w.join(" "),idx++);await sleep(20);continue}
  /* a phrase still being recited: pass on all its words (the app itself waits on the last one, which may be cut in half) */
  const g=GEN,txt=(await run(BUF.slice(SEG,end))).trim();if(live!==id)return;if(g!==GEN)continue;
  const out=dedupe(words(txt),tail).join(" ");if(out&&out!==last){last=out;cb.partial(out,idx)}
  await sleep(40)}}

window.QASR={
 get dev(){return dev},get model(){return MODEL},
 /* switch between "base" and "tiny": the loaded model is let go (only one in memory at a time) and the new one loads on the next start */
 async setModel(m){m=m==="tiny"?"tiny":"base";if(m===MODEL)return;try{localStorage.setItem("tilawa-qsize",m)}catch(e){}MODEL=m;live=0;stopMic();const old=asr;asr=null;loading=null;dev="";err="";CHECKMS=0;PT=[];try{old&&await old.dispose()}catch(e){}},get err(){return err},get checkMs(){return CHECKMS},get avg(){return PT.length?Math.round(PT.reduce((a,b)=>a+b,0)/PT.length):0},get ready(){return !!asr},get live(){return !!live},load,
 /* call straight from the tap */
 start(cb){const id=++live;try{if(!ctx||ctx.state==="closed")ctx=new (window.AudioContext||window.webkitAudioContext)();ctx.resume()}catch(e){}
  (async()=>{try{if(!asr){cb.status&&cb.status("جارٍ تحميل نموذج القرآن…");await load((a,b)=>cb.status&&cb.status(`جارٍ تحميل نموذج القرآن (مرة واحدة فقط)… ${(a/1e6).toFixed(0)} / ${(b/1e6).toFixed(0)} م.ب`))}
    if(live!==id)return;await mic();if(live!==id){stopMic();return}cb.started&&cb.started();await loop(id,cb)}
   catch(e){if(live===id){live=0;stopMic();cb.fail&&cb.fail(String(e&&e.message||e))}}})()},
 stop(){live=0;stopMic()},
 /* forget everything heard so far (the app's own voice: announcements, the sheikh); a pass already running is thrown away */
 skip(){SEG=N;GEN++}
};
})();
