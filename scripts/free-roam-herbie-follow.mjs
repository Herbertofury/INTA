import * as THREE from 'three/webgpu';

// The original follow.lua enables its follower while the player is unseated
// and evaluates at 10 Hz. Here the same live vehicle receives Rapier driving
// inputs, using the parked car's heading and the walker's actual position.
export function createHerbieFollower(game) {
  const {RAPIER,physicalVehicle:car,player} = game;
  const {world} = game.physics;
  const ground = game.world.floor.physical.colliders[0];
  const excludedSensors = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
  const offset = new THREE.Vector3();
  const heading = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const probe = new THREE.Vector3();
  const down = {x:0,y:-1,z:0};
  const angles = [0,-0.38,0.38,-0.83,0.83];
  const chassis = car.chassis.physical.body;
  let active = false;
  let check = 0;
  let steering = 0;
  let acceleration = 0;

  function evaluate() {
    offset.copy(player.position).sub(car.position).setY(0);
    const distance = offset.length();
    acceleration = 0;
    steering = 0;
    if (distance < 2.35 || !Number.isFinite(distance)) return;
    heading.copy(car.forward).setY(0).normalize();
    offset.divideScalar(distance);
    const backwards = heading.dot(offset) < -0.34 && distance < 5.8;
    const sense = backwards ? -1 : 1;
    const range = 1.7 + Math.min(Math.abs(car.forwardSpeed) * 0.27,1.3);
    for (const angle of angles) {
      direction.copy(offset).applyAxisAngle(THREE.Object3D.DEFAULT_UP,angle);
      probe.copy(car.position).addScaledVector(direction, range);
      probe.y += 1.2;
      const hit = ground.castRay(new RAPIER.Ray(probe,down),3.2,true);
      if (hit < 0 || probe.y - hit < game.water.surfaceElevation + 0.07) continue;
      const obstruction = world.castRay(new RAPIER.Ray(car.position,direction),range,true,
        excludedSensors,undefined,undefined,chassis);
      if (obstruction) continue;
      const yaw = Math.atan2(heading.z * direction.x - heading.x * direction.z,
        heading.x * direction.x + heading.z * direction.z);
      const turn = backwards ? yaw - Math.sign(yaw) * Math.PI : yaw;
      steering = THREE.MathUtils.clamp(turn * 2.1 * sense,-1,1);
      acceleration = sense * Math.min(0.55, (distance - 2.25) * 0.22);
      break;
    }
  }

  return {
    get active() { return active; },
    set(value) {
      active = value;
      check = 0;
      steering = acceleration = 0;
    },
    update() {
      if (!active || !game.inputs.filters.has('wandering') || game.intaRadioOpen || game.modals.current || game.menu.current?.isOpen) return;
      check -= game.ticker.deltaScaled;
      if (check <= 0) {
        check = 0.1;
        evaluate();
      }
      player.steering = steering;
      player.accelerating = acceleration;
      player.braking = acceleration === 0 || Math.abs(car.forwardSpeed) > 2.8 ? 0.85 : 0;
    },
  };
}
