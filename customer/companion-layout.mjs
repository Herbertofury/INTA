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
