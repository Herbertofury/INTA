export const PINBALL = Object.freeze({width:480,height:680,radius:9,gravity:740});
export const shooter = {x:435,y:612,railX:415,gateY:164};
export const drain = {x:223,y:652};
export const circuit = {x:223,y:352};

export const cabinetRail = [
  [51,643],[29,604],[29,145],[38,108],[61,76],[94,49],[141,32],[303,32],
  [353,45],[398,70],[429,99],[452,142],[455,170],[455,646],
];
export const shooterRail = [[415,637],[415,164]];
export const launchGate = [[415,164],[453,141]];
export const laneGuides = [
  [[86,455],[82,480],[92,508],[109,544],[132,570]],
  [[360,455],[364,480],[354,508],[337,544],[314,570]],
];
export const laneHeads = laneGuides.map(([head])=>head);
export const slingFaces = [[[108,422],[145,490]],[[338,422],[301,490]]];
export const flippers = [{side:'left',x:132,y:570,direction:1},{side:'right',x:314,y:570,direction:-1}];
export const bumpers = [{x:164,y:225,r:28},{x:282,y:225,r:28},{x:223,y:300,r:29}];
export const rollovers = [{x:132,y:113},{x:223,y:102},{x:314,y:113}];

const segments = points => points.slice(1).map(([x,y],index)=>[...points[index],x,y]);
export const solidRails = [cabinetRail,shooterRail,...laneGuides].flatMap(segments);
export const slingSegments = slingFaces.flatMap(segments);
export const launchGateSegment = launchGate.flat();

export function flipperAngle(flipper, amount) {
  const angle = .32 - amount * .9;
  return flipper.direction === 1 ? angle : Math.PI - angle;
}
export const flipperLength = 72;
export const flipperRubber = 7;

// The guide wires, scoring switches and ball all follow the same cubic. The
// middle of each wire lifts clear of play so a descending shot goes under it.
export function orbitPoint(side,u) {
  const v=1-u;
  const x=91*v*v*v+3*37*v*v*u+3*34*v*u*u+160*u*u*u;
  return {x:side?446-x:x,y:400*v*v*v+3*259*v*v*u+3*134*v*u*u+139*u*u*u,
    lift:Math.sin(Math.PI*u)*40};
}
export const orbitWires=[0,1].map(side=>Array.from({length:41},(_,i)=>orbitPoint(side,i/40)));

export function enterOrbit(s,previousY) {
  const b=s.ball;
  if(s.inShooter||s.fleet?.departure||s.t<s.tiltUntil||previousY<400||b.y>=400||b.vy>-240)return;
  const side=b.x>223?1:0;
  if(Math.abs(b.x-orbitWires[side][0].x)>16)return;
  s.orbit={side,u:0,lift:0,duration:Math.max(.43,Math.min(.82,367/Math.hypot(b.vx,b.vy)))};
  s.events.push({type:'orbit-enter',x:b.x,y:b.y});
}

export function advanceOrbit(s,dt) {
  const route=s.orbit;
  route.u=Math.min(1,route.u+dt/route.duration);
  const p=orbitPoint(route.side,route.u);
  Object.assign(s.ball,{vx:(p.x-s.ball.x)/dt,vy:(p.y-s.ball.y)/dt,x:p.x,y:p.y});
  route.lift=p.lift;
  if(route.u<1)return;
  s.ball.vx=(route.side?-1:1)*Math.min(835,355/route.duration);
  s.ball.vy=32;
  s.orbit=null;
  s.orbitMask|=1<<route.side;
  const jackpot=s.orbitMask===3;
  if(jackpot){
    s.orbitMask=0;
    s.multiplier=Math.min(5,s.multiplier+1);
    if(s.siege)s.siege.hull=Math.min(s.siege.maxHull,s.siege.hull+18);
  }
  return jackpot?'orbit-pair':'orbit-exit';
}
