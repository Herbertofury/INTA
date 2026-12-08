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
