// Travel to the upper gallery on the main aisle, then use the fuel
// crosswalk to reach both wings. The back wall now has structural towers.
export function deckKey({x,z,cells}){
  const side=target=>x<target?'d':'a';
  const walk=target=>z>target?'w':'s';
  if(cells.length===0)return Math.abs(x)>.58?side(0):walk(10);
  const high=cells.find(c=>c.x===0);
  if(high)return Math.abs(x)>.58?side(0):walk(high.z);
  const target=cells[0];
  return Math.abs(z-target.z)>.55?walk(target.z):side(target.x);
}
export function pilotDeck(deck){
  const key=deckKey(deck);
  return {left:key==='a',right:key==='d',forward:key==='w',backward:key==='s',fire:true};
}
