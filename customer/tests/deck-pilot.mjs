// A world-space input pilot. It has to touch every fuel cell then the hatch.
// Move across the open crosswalks to stay clear of both rows of columns.
export function pilotDeck(deck){
  const {x,z,cells}=deck;
  const target=cells.find(c=>c.x===0)??cells[0]??{x:0,z:10};
  const side=Math.sign(target.x-x);
  if(Math.abs(x-target.x)>.35&&(target.x===0||Math.abs(z)>5.8)){
    return {left:side<0,right:side>0,fire:true};
  }
  return {forward:z>target.z,backward:z<=target.z,fire:true};
}
