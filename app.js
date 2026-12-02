import {makePigment} from './pigment.js';
import {cast} from './cast.js';
import {createFilm} from './film.js';
import {createDust} from './dust.js';
import {attachCamera} from './camera.js';
const el=id=>document.getElementById(id);
const layer=el('figure-layer'), poster=el('actor-poster'), motion=matchMedia('(prefers-reduced-motion: reduce)');
const film=createFilm(el('actor-film'),el('clip-player'),layer,motion);
const modeButton=el('pigment-mode');
try{
  const renderPigment=makePigment(el('actor-pigment'),el('clip-player'),poster,layer,motion);
  if(renderPigment){
    modeButton.hidden=false;
    modeButton.addEventListener('click',()=>{
      const enabled=modeButton.getAttribute('aria-pressed')!=='true';
      modeButton.setAttribute('aria-pressed',String(enabled));
      renderPigment(enabled);film.replay();
    });
  }
}catch(error){console.warn('粒子身段不可用',error);}
let dust;
try{dust=createDust(el('particles'),layer);}catch(error){console.warn('粒子绘制不可用',error);}
const posterCache=new Map();
function picture(key){
  if(!posterCache.has(key)){const img=new Image();img.src='assets/'+key+'.webp';posterCache.set(key,img);}
  return posterCache.get(key);
}
let person=0, move=0, detail=0, busy=false, queued=null;
function button(label,active,fn){
  const btn=document.createElement('button');btn.type='button';btn.textContent=label;
  btn.setAttribute('aria-pressed',String(active));btn.addEventListener('click',fn);return btn;
}
function displayDetail(i){
  const actor=cast[person]; detail=i;
  el('swatches').replaceChildren(...actor.details.map(([label],j)=>button(label,i===j,()=>displayDetail(j))));
  const [name,key,copy]=actor.details[i];el('detail-title').textContent=name;el('detail-copy').textContent=copy;
  el('detail-photo').src='assets/'+key+'.webp';el('detail-photo').alt=actor.name+'的'+name;
}
cast.forEach((actor,i)=>{
  const btn=button('',i===0,()=>change(i,0)); const face=new Image();face.src='assets/'+actor.id+'-face.webp';face.alt='';
  const info=document.createElement('span'), name=document.createElement('b'), role=document.createElement('small');
  name.textContent=actor.name;role.textContent=actor.role;info.append(name,role);btn.append(face,info);el('actors').append(btn);
});
function show(i,j,autoplay=true){
  const changed=i!==person;person=i;move=j;const actor=cast[i], [name,key,start=0]=actor.moves[j];
  el('actor-name').textContent=actor.name;el('role').textContent=actor.role;el('roman').textContent=actor.roman;
  el('story').textContent=actor.story;el('view-name').textContent=name;el('stage').style.setProperty('--glow',actor.color);
  poster.src=picture(posterKey(i,j)).src;poster.alt=actor.name+' · '+name;
  const next=actor.moves[j+1];film.load(key,start,next && next[1]===key ? next[2] : Infinity,autoplay);
  [...el('actors').children].forEach((btn,k)=>btn.setAttribute('aria-pressed',String(i===k)));
  el('actions').replaceChildren(...actor.moves.map(([label],k)=>button(label,k===j,()=>change(i,k))));
  displayDetail(changed?0:detail);
}
function posterKey(i,j){const item=cast[i].moves[j];return item[1]+(item[2]>0?'-second':'');}
async function change(i,j,direction=1){
  if(busy){queued=[i,j,direction];return;}
  if(sceneOpen) closeScene(false);
  if(i===person&&j===move){film.replay();return;}
  cancelAnimationFrame(sceneFrame);dust?.draw(1);el('particles').style.opacity='';layer.style.opacity='';
  busy=true;
  const target=picture(posterKey(i,j));
  try{
    await target.decode();
    if(dust&&!motion.matches){
      const source=film.source()||poster;
      dust.prepare(source,target,direction);el('clip-player').pause();
      await new Promise(resolve=>{
        const start=performance.now();let swapped=false;
        function tick(now){
          const t=Math.min(1,(now-start)/1320);
          if(t>=.49&&!swapped){show(i,j,false);swapped=true;}
          layer.style.opacity=t<.5?Math.max(0,1-t/.27):Math.max(0,(t-.68)/.32);
          dust.draw(t);
          if(t<1)requestAnimationFrame(tick);else {film.resume();resolve();}
        }
        requestAnimationFrame(tick);
      });
    }else show(i,j);
  }catch(error){console.warn('转场载入',error);show(i,j);}
  finally{layer.style.opacity='';busy=false;const next=queued;queued=null;if(next&&(next[0]!==person||next[1]!==move))change(...next);}
}
function gesture(type,direction=1){
  if(busy)return;
  if(type==='gather'){playScene((lastScene+1)%scenes.length);return;}
  if(sceneOpen)closeScene(false);
  if(type==='swipe')change((person+direction+cast.length)%cast.length,0,direction);
  if(type==='spread')change(person,(move+1)%cast[person].moves.length);
  if(type==='lift')displayDetail((detail+1)%cast[person].details.length);
}
const scenes=[
  ['cross','暗中错身','四手摸空，两人擦肩。'],
  ['duel','客栈夜斗','听声转位，一桌之间见身手。'],
  ['lamp','点灯释疑','灯火一明，方知彼此同心。']
];
let sceneOpen=false, lastScene=-1, sceneFrame=0;
const screen=el('scene-screen'), player=el('scene-film');
function sceneButtons(active){
  [...el('scene-list').children].forEach((b,i)=>b.setAttribute('aria-pressed',String(i===active)));
}
function sceneDust(entering){
  cancelAnimationFrame(sceneFrame);
  const particles=el('particles');particles.style.opacity='';
  if(!dust||motion.matches)return;
  const cur=film.source()||poster;
  dust.prepare(cur,cur,1);
  const start=performance.now(), duration=800;
  function tick(now){
    const t=Math.min(1,(now-start)/duration);
    dust.draw(entering?t*.59:.46+t*.54);
    particles.style.opacity=entering?String(Math.min(1,2*(1-t))):String(Math.min(1,t*4));
    if(!entering)layer.style.opacity=String(Math.max(0,(t-.45)/.55));
    if(t<1)sceneFrame=requestAnimationFrame(tick);
    else{dust.draw(1);particles.style.opacity='';layer.style.opacity='';if(!entering)film.resume();}
  }
  sceneFrame=requestAnimationFrame(tick);
}
function closeScene(resume=true){
  cancelAnimationFrame(sceneFrame);dust?.draw(1);el('particles').style.opacity='';
  sceneOpen=false;player.pause();screen.hidden=true;sceneButtons(-1);
  if(resume){
    const actor=cast[person], [_,key,start=0]=actor.moves[move], next=actor.moves[move+1];
    film.load(key,start,next&&next[1]===key?next[2]:Infinity,false);
    if(dust&&!motion.matches){layer.style.opacity='0';sceneDust(false);}
    else film.resume();
  }
}
async function playScene(i){
  if(busy)return;
  cancelAnimationFrame(sceneFrame);
  const [key,title]=scenes[i];lastScene=i;sceneOpen=true;
  layer.style.opacity='';el('clip-player').pause();sceneDust(true);
  el('scene-title').textContent=title;screen.hidden=false;
  player.poster='assets/'+key+'.webp';player.src='assets/'+key+'.mp4';sceneButtons(i);
  try{await player.play();}catch(e){if(e.name!=='AbortError')player.controls=true;}
}
scenes.forEach(([key,title,copy],i)=>{
  const item=button('',false,()=>playScene(i)), img=new Image(), caption=document.createElement('span');
  const label=document.createElement('b'),desc=document.createElement('small');label.textContent=title;desc.textContent=copy;
  caption.append(label,desc);img.src='assets/'+key+'.webp';img.alt='';item.append(img,caption);el('scene-list').append(item);
});
el('leave-scene').addEventListener('click',()=>closeScene());
player.addEventListener('ended',()=>closeScene());player.addEventListener('error',()=>{if(sceneOpen)closeScene()});
addEventListener('keydown',e=>{if(e.key==='Escape'&&sceneOpen)closeScene()});
el('replay').addEventListener('click',()=>film.replay());
document.querySelectorAll('[data-demo]').forEach(btn=>btn.addEventListener('click',()=>gesture(btn.dataset.demo)));
addEventListener('keydown',event=>{
  if(event.metaKey||event.ctrlKey||event.altKey||event.repeat)return;
  if(['ArrowLeft','ArrowRight'].includes(event.key)){event.preventDefault();gesture('swipe',event.key==='ArrowRight'?1:-1);}
});
show(0,0);
for(const [i,actor] of cast.entries())actor.moves.forEach((_,j)=>picture(posterKey(i,j)));
attachCamera(gesture);
