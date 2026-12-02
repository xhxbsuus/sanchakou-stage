const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function palm(hand) {
  const wrist=hand[0];
  const scale=Math.max(.025,dist(wrist,hand[9]));
  const open=[5,9,13,17].filter(base=>{
    const a=hand[base], b=hand[base+1], c=hand[base+3];
    const cosine=((a.x-b.x)*(c.x-b.x)+(a.y-b.y)*(c.y-b.y))/Math.max(.00001,dist(a,b)*dist(b,c));
    return cosine<-.57 && dist(wrist,c)>1.15*dist(wrist,b);
  }).length>=3;
  return {x:1-(wrist.x+hand[9].x)/2,y:(wrist.y+hand[9].y)/2,scale,open};
}
export function createGestureReader(onAction) {
  let sample=null, history=[], blocked=false, releasedAt=null, seenAt=0, stableAt=0;
  function reset(){sample=null;history=[];blocked=false;releasedAt=null;seenAt=0;stableAt=0;}
  function read(hands, now) {
    const palms=hands.map(palm).sort((a,b)=>a.x-b.x);
    const mode=palms.length && palms.every(p=>p.open) ? palms.length : 0;
    if(blocked){
      if(!palms.some(p=>p.open)){releasedAt??=now;if(now-releasedAt>390)reset();}
      else releasedAt=null;
      return blocked?'收掌复位':'等待起势';
    }
    if(!mode){if(now-seenAt>170){sample=null;history=[];}return '等待张掌';}
    const raw={mode,x:palms.reduce((s,p)=>s+p.x,0)/mode,y:palms.reduce((s,p)=>s+p.y,0)/mode,
      gap:mode===2?palms[1].x-palms[0].x:0,dy:mode===2?palms[1].y-palms[0].y:0,scale:palms[0].scale};
    if(!sample||sample.mode!==mode||now-seenAt>210){sample=raw;history=[];stableAt=now;}
    seenAt=now;
    for(const key of ['x','y','gap','dy','scale'])sample[key]+=.6*(raw[key]-sample[key]);
    if(now-stableAt<135)return '手势准备';
    history.push({...sample,time:now});
    while(history.length>1 && now-history[0].time>590)history.shift();
    const anchor=history[0];
    const elapsed=now-anchor.time;
    if(elapsed<100)return '已就绪';
    const dx=sample.x-anchor.x, up=anchor.y-sample.y, spread=sample.gap-anchor.gap;
    let action=null;
    if(mode===1 && Math.abs(dx)>Math.max(.145,sample.scale*.85) && Math.abs(dx)>1.9*Math.abs(up)) action='swipe';
    if(mode===2 && spread>.163 && spread/2>Math.abs(dx)+.012 && spread>1.5*Math.abs(up)) action='spread';
    if(mode===2 && spread<-.163 && -spread/2>Math.abs(dx)+.012 && -spread>1.5*Math.abs(up)) action='gather';
    if(mode===2 && up>.132+Math.abs(sample.dy-anchor.dy)/2 && up>Math.abs(dx)*1.6 && Math.abs(spread)<.10) action='lift';
    if(action){blocked=true;onAction(action,dx<0?1:-1);return '收掌复位';}
    return '已就绪';
  }
  return {read,reset};
}
