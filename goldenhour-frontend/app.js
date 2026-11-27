const RES={icu:'ICU bed',cath:'Cath lab',ct:'CT scan',blood:'Blood bank',vent:'Ventilator',mat:'Maternity OT',burn:'Burn unit',neuro:'Neuro team',trauma:'Trauma OT'};
const BASE=[
{id:'heart',ic:'❤️',name:'Heart Attack',hi:'हार्ट अटैक',hot:1,desc:'Blocked blood flow to the heart. Every minute counts; the hospital needs a cath lab and ICU ready before you arrive.',needs:['cath','icu']},
{id:'accident',ic:'🚑',name:'Accident',hi:'दुर्घटना',desc:'Road or fall injury with bleeding or fractures. Needs trauma surgery, scans and blood on hand.',needs:['trauma','ct','blood']},
{id:'stroke',ic:'🧠',name:'Stroke',hi:'स्ट्रोक',desc:'Sudden weakness, slurred speech or face drooping. A CT scan and neuro team within the first hour matter most.',needs:['ct','neuro','icu']},
{id:'breathing',ic:'🫁',name:'Breathing',hi:'सांस की तकलीफ',desc:'Severe breathlessness, asthma attack or low oxygen. Needs oxygen support and a ventilator on standby.',needs:['vent','icu']},
{id:'pregnancy',ic:'🤰',name:'Pregnancy',hi:'प्रसव',desc:'Labour or pregnancy complications. Needs a maternity OT and blood bank for mother and baby.',needs:['mat','blood']},
{id:'burns',ic:'🔥',name:'Burns',hi:'जलना',desc:'Fire, scald or chemical burns. Needs a burn unit and ICU; cool the burn with clean water on the way.',needs:['burn','icu']}];
const custom=()=>{try{return JSON.parse(localStorage.gh_custom||'[]')}catch(e){return[]}};
const DISEASES=()=>BASE.concat(custom());
const HOSP=[
{id:'A',name:'City Care Hospital',km:3.2,min:6,x:250,y:70,r:{icu:2,cath:0,ct:1,blood:2,vent:1,mat:1,burn:0,neuro:0,trauma:1}},
{id:'B',name:'Raipur Heart & Trauma Centre',km:6,min:8,x:300,y:150,r:{icu:4,cath:1,ct:2,blood:3,vent:3,mat:0,burn:0,neuro:1,trauma:2}},
{id:'C',name:'Sunrise Women & Child Hospital',km:7.5,min:14,x:110,y:80,r:{icu:1,cath:0,ct:1,blood:1,vent:0,mat:3,burn:0,neuro:0,trauma:0}},
{id:'D',name:'Government Medical College Hospital',km:9.8,min:19,x:330,y:230,r:{icu:6,cath:1,ct:3,blood:5,vent:4,mat:2,burn:2,neuro:2,trauma:3}}];
const q=k=>new URLSearchParams(location.search).get(k);
const curD=()=>DISEASES().find(d=>d.id===(q('d')||localStorage.gh_d))||BASE[0];
function status(h,d){const v=d.needs.map(n=>h.r[n]);return v.some(x=>!x)?'no':v.some(x=>x<2)?'low':'ok'}
function chips(h,d){return d.needs.map(n=>{const c=h.r[n];return`<span class="chip ${c?c<2?'low':'':'no'}">${RES[n]}: ${c?c+' free':'none'}</span>`}).join('')}
function renderMap(el,list,sel){
const roads='<path d="M0 200H400M0 90H400M130 0V300M280 0V300" stroke="#fff" stroke-width="9" fill="none"/>';
let s=`<svg viewBox="0 0 400 300" role="img" aria-label="Map of nearby hospitals">${roads}`;
list.forEach(h=>{const on=h.id===sel;s+=`<polyline points="60,260 130,200 ${h.x},${h.y}" fill="none" stroke="${on?'#0f6b4b':'#9db8ab'}" stroke-width="${on?5:2.5}"/><g><rect x="${h.x-13}" y="${h.y-13}" width="26" height="26" rx="7" fill="#0f6b4b"/><path d="M${h.x-6} ${h.y}h12M${h.x} ${h.y-6}v12" stroke="#fff" stroke-width="3"/><text x="${h.x+17}" y="${h.y+5}" font-size="13" font-weight="800" fill="#10213a">${h.id}</text></g>`});
el.innerHTML=s+`<circle cx="60" cy="260" r="9" fill="#e5402a" stroke="#fff" stroke-width="3"/><text x="74" y="264" font-size="12" font-weight="700" fill="#10213a">You</text></svg>`}
function topbar(){document.write(`<header class="top"><div class="in"><a class="logo" href="index.html">GOLDENHOUR</a><nav><a href="index.html">Home</a><a href="diseases.html">Conditions</a><a href="choose.html">Book</a></nav><a class="btn red sm" href="tel:108">Call 108 / 112</a></div></header>`)}
function hospitalPage(mode){
const d=curD(),amb=mode==='amb';
document.getElementById('t').textContent=d.name;
const list=HOSP.slice().sort((a,b)=>(status(a,d)=='no')-(status(b,d)=='no')||a.min-b.min);
let sel=list[0].id;const box=document.getElementById('list');
function draw(){renderMap(document.getElementById('map'),list,sel);
box.innerHTML=list.map(h=>{const st=status(h,d);return`<div class="card hosp ${st=='ok'?'':st=='low'?'warn':'bad'} ${h.id==sel?'sel':''}" data-id="${h.id}" tabindex="0"><h3><span>${h.name}</span><span>${h.min} min · ${h.km} km</span></h3><div>${chips(h,d)}</div><div class="row"><button class="btn sm" ${st=='no'?'disabled':''} data-book="${h.id}">${amb?'Book ambulance + bed':'Reserve bed and open route'}</button></div></div>`}).join('')}
draw();
box.onclick=e=>{const b=e.target.closest('[data-book]'),c=e.target.closest('[data-id]');
if(b){localStorage.gh_book=JSON.stringify({h:b.dataset.book,d:d.id,mode,t:Date.now()});location.href=amb?'ambulance-dashboard.html':'self-dashboard.html'}
else if(c){sel=c.dataset.id;draw()}}}
function dashboard(mode){
const bk=JSON.parse(localStorage.gh_book||'null');const amb=mode==='amb';
if(!bk){document.getElementById('app').innerHTML='<div class="card"><h2>No booking yet</h2><p class="sub">Pick a condition and a hospital first.</p><a class="btn" href="index.html">Start</a></div>';return}
const h=HOSP.find(x=>x.id===bk.h),d=DISEASES().find(x=>x.id===bk.d)||BASE[0],bak=HOSP.find(x=>x.id==='D'&&h.id!=='D')||HOSP[1];
const S=amb?['Alert sent to '+h.name,h.name+' is preparing '+d.needs.map(n=>RES[n]).join(' + '),'Ambulance dispatched to your location','Ambulance reached you','On the way to '+h.name,'Team waiting at the gate']
:['Alert sent to '+h.name,h.name+' is preparing '+d.needs.map(n=>RES[n]).join(' + '),'Route shared with you: '+h.km+' km','You are driving. Stay on the route','Stretcher and doctor ready at the gate','Arrived'];
let step=0,left=60,eta=h.min+(amb?5:0),replied=false;
const $=id=>document.getElementById(id),log=m=>{$('feed').insertAdjacentHTML('afterbegin',`<li><time>${new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit'})}</time>${m}</li>`)};
function draw(){$('steps').innerHTML=S.map((s,i)=>`<li class="${i<step?'done':i==step?'now':''}">${s}</li>`).join('');
$('eta').textContent=eta+' min';$('ring').style.setProperty('--p',(replied?100:(60-left)/60*100)+'%');$('cd').textContent=replied?'✓':'0:'+String(left).padStart(2,'0');
$('res').innerHTML=d.needs.map(n=>`<div><b>${RES[n]}</b> <span>${h.r[n]} free</span><div class="bar"><i style="width:${Math.min(100,h.r[n]*25)}%"></i></div></div>`).join('');
$('warn').hidden=replied||left>0}
log('Booking created for '+d.name);draw();
setInterval(()=>{if(!replied&&left>0)left--;
if(!replied&&left===45){replied=true;step=1;log(h.name+' confirmed. Preparing now.')}
if(replied&&step<S.length-1&&left%8===0&&left<45+0){}
draw()},1000);
setInterval(()=>{if(!replied)return;if(step<S.length-1){step++;log(S[step])}
if(eta>1)eta--;const k=d.needs[Math.floor(Math.random()*d.needs.length)];
if(Math.random()<.4&&h.r[k]>1){h.r[k]--;log('Update: '+RES[k]+' count at '+h.name+' is now '+h.r[k])}draw()},6000);
$('sw').onclick=()=>{localStorage.gh_book=JSON.stringify({...bk,h:bak.id});location.reload()};
$('bk').textContent=bak.name;$('hn').textContent=h.name}

document.addEventListener('DOMContentLoaded',()=>{const m=document.querySelector('main.wrap'),h=m.querySelector('h1'),s=m.querySelector('.sub');if(!h)return;
const hero=document.createElement('section');hero.className='hero';const i=document.createElement('div');i.className='in';
if(document.getElementById('g'))i.innerHTML='<span class="badge">Emergency help in minutes</span>';
i.appendChild(h);if(s)i.appendChild(s);hero.appendChild(i);m.parentNode.insertBefore(hero,m)});
