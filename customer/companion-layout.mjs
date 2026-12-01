/** Viewport coordinates keep the actor and its controls on screen at any zoom. */
export function companionPosition(x, y, viewport, actor = {width:124,height:108}) {
  const width=Math.max(0,Number(viewport.width)||0),height=Math.max(0,Number(viewport.height)||0);
  return {x:Math.max(8,Math.min(Math.max(8,width-actor.width-8),Number(x)||8)),y:Math.max(8,Math.min(Math.max(8,height-actor.height-44),Number(y)||8))};
}
export function companionBubble(position, viewport, actor, bubble={width:330,height:230}, avoid=[]) {
  const width=Math.min(bubble.width,Math.max(160,viewport.width-24));
  const left=Math.max(12,Math.min(viewport.width-width-12,position.x+actor.width-width));
  const above=position.y-bubble.height-16;
  const top=above>=12?above:Math.min(viewport.height-bubble.height-12,position.y+actor.height+42);
  const height=Math.min(bubble.height,viewport.height-24),clamp=(x,y)=>({left:Math.max(12,Math.min(viewport.width-width-12,x)),top:Math.max(12,Math.min(viewport.height-height-12,y)),width});
  const candidates=[clamp(left,top),clamp(position.x+actor.width+14,position.y-height/2),clamp(position.x-width-14,position.y-height/2),clamp(left,position.y+actor.height+42),clamp(viewport.width-width-12,12),clamp(12,12)];
  const overlap=(a,b)=>Math.max(0,Math.min(a.left+width,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.top+height,b.bottom)-Math.max(a.top,b.top));
  const score=c=>avoid.reduce((n,r)=>n+overlap(c,r)*(r.weight||1),0);
  return candidates.reduce((best,c)=>score(c)<score(best)?c:best,candidates[0]);
}
export function companionDestination(target, viewport, actor={width:124,height:108}) {
  const roomRight=viewport.width-target.right;
  const x=roomRight>actor.width+24?target.right+14:Math.max(8,target.left-actor.width-14);
  return companionPosition(x,target.bottom-actor.height,viewport,actor);
}
