/** All companion surfaces share coordinates from the visible browser viewport. */
export function companionViewport(viewport = {}) {
  const finite = value => Number.isFinite(Number(value)) ? Number(value) : 0;
  const left = Math.max(0, finite(viewport.left)), top = Math.max(0, finite(viewport.top));
  const width = Math.max(0, finite(viewport.width)), height = Math.max(0, finite(viewport.height));
  return {left, top, width, height, right: left + width, bottom: top + height};
}

export function companionPosition(x, y, viewport, actor = {width:124,height:108}) {
  const view = companionViewport(viewport);
  const clamp = (value, minimum, maximum) => Math.max(minimum, Math.min(Math.max(minimum, maximum), Number(value) || minimum));
  return {x:clamp(x,view.left+8,view.right-actor.width-8),y:clamp(y,view.top+8,view.bottom-actor.height-44)};
}

/** Reserve the actor and More button before considering overlap with page controls. */
export function companionBubble(position, viewport, actor, bubble={width:300,height:180}, avoid=[]) {
  const view = companionViewport(viewport), gap = 12;
  const bounds = {left:view.left+gap, top:view.top+gap, right:Math.max(view.left+gap,view.right-gap), bottom:Math.max(view.top+gap,view.bottom-gap)};
  const desiredWidth = Math.min(Math.max(1,bubble.width), Math.max(1,view.width-gap*2));
  const desiredHeight = Math.min(Math.max(1,bubble.height), Math.max(1,view.height-gap*2));
  const regions = [
    {...bounds,bottom:Math.min(bounds.bottom,position.y-gap),side:'above'},
    {...bounds,right:Math.min(bounds.right,position.x-gap),side:'left'},
    {...bounds,left:Math.max(bounds.left,position.x+actor.width+gap),side:'right'},
    {...bounds,top:Math.max(bounds.top,position.y+actor.height+42),side:'below'},
  ].filter(region=>region.right>region.left&&region.bottom>region.top);
  // Short zoomed viewports use a smaller scrollable panel in the largest free region.
  const readable=regions.filter(region=>region.right-region.left>=Math.min(160,desiredWidth)&&region.bottom-region.top>=Math.min(96,desiredHeight));
  const candidates=(readable.length?readable:regions).map(region=>{
    const width=Math.min(desiredWidth,region.right-region.left),height=Math.min(desiredHeight,region.bottom-region.top);
    const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
    const left=clamp(region.side==='right'?region.left:position.x+actor.width-width,region.left,region.right-width);
    const top=clamp(region.side==='above'?position.y-height-gap:region.side==='below'?region.top:position.y+(actor.height-height)/2,region.top,region.bottom-height);
    return {left,top,width,height,maxHeight:region.bottom-region.top,regionBottom:region.bottom,side:region.side};
  });
  if(!candidates.length)return {left:bounds.left,top:bounds.top,width:desiredWidth,height:desiredHeight,maxHeight:desiredHeight,regionBottom:bounds.bottom,side:'fallback'};
  const overlap=(a,b)=>Math.max(0,Math.min(a.left+a.width,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.top+a.height,b.bottom)-Math.max(a.top,b.top));
  const score=card=>avoid.reduce((total,rect)=>total+overlap(card,rect)*(rect.weight||1),0)+(desiredWidth*desiredHeight-card.width*card.height)*2;
  return candidates.reduce((best,card)=>score(card)<score(best)?card:best,candidates[0]);
}

export function companionDestination(target, viewport, actor={width:124,height:108}) {
  const view=companionViewport(viewport),roomRight=view.right-target.right;
  const x=roomRight>actor.width+24?target.right+14:Math.max(view.left+8,target.left-actor.width-14);
  return companionPosition(x,target.bottom-actor.height,viewport,actor);
}

/** Tie the cue to the final rendered card, not its initial estimated size. */
export function companionCue(side, actor, card) {
  const cx=actor.left+actor.width/2, cy=actor.top+actor.height/2;
  const inset=(v,min,max)=>max-min<24?(min+max)/2:Math.max(min+12,Math.min(max-12,v));
  switch(side){
    case 'above': return {direction:'Up',left:inset(cx,card.left,card.right),top:card.bottom};
    case 'below': return {direction:'Down',left:inset(cx,card.left,card.right),top:card.top};
    case 'left': return {direction:'Left',left:card.right,top:inset(cy,card.top,card.bottom)};
    case 'right': return {direction:'Right',left:card.left,top:inset(cy,card.top,card.bottom)};
    default: return null;
  }
}

/** Find the closest unblocked position for disjoint anchored hit regions. */
export function safeOverlayOffset(boxes, controls, viewport, {gap=12,inset=6,fixed=false}={}) {
  if (!boxes.length) return {x:0,y:0};
  const xLow=Math.max(...boxes.map(box=>viewport.left+inset-box.left));
  const xHigh=Math.min(...boxes.map(box=>viewport.right-inset-box.right));
  const yLow=Math.max(...boxes.map(box=>viewport.top+inset-box.top));
  const yHigh=Math.min(...boxes.map(box=>viewport.bottom-inset-box.bottom));
  if (xLow>xHigh || yLow>yHigh) return null;
  const clamp=(value,low,high)=>Math.max(low,Math.min(high,value));
  const blocked=[];
  for (const box of boxes) for (const control of controls) {
    const b={left:control.left-gap-box.right,right:control.right+gap-box.left,
      top:control.top-gap-box.bottom,bottom:control.bottom+gap-box.top};
    if (b.left<xHigh && b.right>xLow && b.top<yHigh && b.bottom>yLow) blocked.push(b);
  }
  if(fixed)return xLow<=0&&xHigh>=0&&yLow<=0&&yHigh>=0&&!blocked.some(b=>b.left<0&&b.right>0&&b.top<0&&b.bottom>0)?{x:0,y:0}:null;
  const ys=[clamp(0,yLow,yHigh),yLow,yHigh];
  for(const b of blocked) {
    if (b.top>=yLow && b.top<=yHigh) ys.push(b.top);
    if (b.bottom>=yLow && b.bottom<=yHigh) ys.push(b.bottom);
  }
  let best=null;
  for (const y of new Set(ys)) {
    if (best && y*y>best.score) continue;
    const active=blocked.filter(b=>y>b.top && y<b.bottom).sort((a,b)=>a.left-b.left);
    let x=clamp(0,xLow,xHigh), left=x, right=x;
    for (const b of active) {
      if (b.left<right && b.right>right) right=b.right;
    }
    for(let i=active.length-1;i>=0;i--) {
      const b=active[i];
      if(b.left<left && b.right>left) left=b.left;
    }
    if (left<xLow && right>xHigh) continue;
    x=left>=xLow && (right>xHigh || Math.abs(left)<=Math.abs(right))?left:right;
    const score=x*x+y*y;
    if (!best || score<best.score) best={x,y,score};
  }
  return best?{x:best.x,y:best.y}:null;
}

function rayEntry(point, direction, rect) {
  let low=0,high=1;
  for(const [value,delta,min,max] of [[point.x,direction.x,rect.left,rect.right],[point.y,direction.y,rect.top,rect.bottom]]){
    if(!delta){if(value<min||value>max)return null;continue;}
    const a=(min-value)/delta,b=(max-value)/delta;
    low=Math.max(low,Math.min(a,b));high=Math.min(high,Math.max(a,b));
    if(high<low)return null;
  }
  return low;
}

/** Only yield when recent motion points through the assistant toward a real control. */
export function companionApproach(previous, point, controls, surfaces) {
  const dx=point.x-previous.x,dy=point.y-previous.y, distance=Math.hypot(dx,dy);
  if(distance<3||point.t-previous.t>130)return null;
  const length=Math.min(94,Math.max(36,distance*6)), direction={x:dx*length/distance,y:dy*length/distance};
  let surfaceEntry=Infinity,target=null,targetEntry=Infinity;
  for(const box of surfaces){
    const entry=rayEntry(point,direction,box);
    if(entry===0)return null; // Already interacting with the companion.
    if(entry!==null)surfaceEntry=Math.min(surfaceEntry,entry);
  }
  if(!Number.isFinite(surfaceEntry))return null;
  for(const control of controls){
    const entry=rayEntry(point,direction,control);
    if(entry!==null&&entry<targetEntry){target=control;targetEntry=entry;}
  }
  if(!target||surfaceEntry>=targetEntry)return null;
  const end={x:point.x+direction.x*targetEntry,y:point.y+direction.y*targetEntry};
  const start={x:point.x+direction.x*surfaceEntry,y:point.y+direction.y*surfaceEntry};
  const pad=7;
  return {target,left:Math.min(start.x,end.x)-pad,right:Math.max(start.x,end.x)+pad,
    top:Math.min(start.y,end.y)-pad,bottom:Math.max(start.y,end.y)+pad,weight:80};
}

/** A conservative envelope keeps every point of an animated return out of protected space. */
export function clearCompanionSweep(from,to,size,obstacles,gap=2){
  const left=Math.min(from.x,to.x)-gap,right=Math.max(from.x,to.x)+size.width+gap;
  const top=Math.min(from.y,to.y)-gap,bottom=Math.max(from.y,to.y)+size.height+gap;
  return !obstacles.some(box=>left<box.right&&right>box.left&&top<box.bottom&&bottom>box.top);
}
