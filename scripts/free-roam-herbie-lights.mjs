import * as THREE from 'three/webgpu';
import {texture, uniform} from 'three/tsl';

// These material names are the outputs of the selected JBeam glow maps.
const lampChannels = [
  [/^bug_headlight(?:_glass)?(?:\.|$)/u,'headlights'],
  [/^bug_signal_us_(?:glass_)?[FR]L(?:\.|$)/u,'left'],
  [/^bug_signal_us_(?:glass_)?[FR]R(?:\.|$)/u,'right'],
  [/^bug_ta(?:il|li)light_us_(?:glass_)?R[LR](?:\.|$)/u,'tail'],
  [/^bug_(?:speedometer|gauges(?:_needle)?)(?:\.|$)/u,'gauges'],
  [/^bug_dash_light_highbeam(?:\.|$)/u,'highBeam'],
  [/^bug_dash_light_signal(?:\.|$)/u,'dashSignal'],
];

export function mountHerbieLights(game,body) {
  const {player} = game;
  const levels = {headlights:0, tail:0, left:0, right:0, gauges:0, highBeam:0, dashSignal:0};
  const lamps = new Map();
  const brakeLevel = uniform(0);
  const boostLevel = uniform(0);
  const boostColor = uniform(new THREE.Color('#ff7753'));
  const factoryBoost = new THREE.Color('#ff7753');
  body.traverse(mesh => {
    if (!mesh.isMesh) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const result = materials.map(material => {
      if (!material.emissiveMap) return material;
      const channel = lampChannels.find(([pattern]) => pattern.test(material.name))?.[1];
      if (!channel) return material;
      if (!lamps.has(material)) {
        const lamp = channel === 'tail' ? new THREE.MeshPhysicalNodeMaterial() : material.clone();
        lamp.emissiveIntensity = 0;
        if (channel === 'tail') {
          THREE.MeshPhysicalMaterial.prototype.copy.call(lamp,material);
          const pattern = texture(material.emissiveMap).rgb;
          lamp.emissiveNode = pattern.mul(brakeLevel).add(boostColor.mul(pattern.r.max(pattern.g).max(pattern.b)).mul(boostLevel));
        }
        lamps.set(material,{lamp,channel});
      }
      return lamps.get(material).lamp;
    });
    mesh.material = Array.isArray(mesh.material) ? result : result[0];
  });
  const beam = new THREE.SpotLight(0xffedc9,0,24,0.34,0.61,1.1);
  beam.position.set(0,0.66,1.38);
  beam.target.position.set(0,0.16,12);
  body.add(beam,beam.target);
  let selected = 0;
  let signal = 0;
  let phaseStart = 0;
  let previousPhase = -1;
  let autoCancel = false;
  let lit = false;
  const lightsSwitch = body.getObjectByName('bug_controls_dashboard_light_knob');
  const lever = body.getObjectByName('bug_indicatorlever');
  const throttle = body.getObjectByName('bug_inputs_pedals_throttle');
  const brake = body.getObjectByName('bug_inputs_pedals_brake');
  const shift = body.getObjectByName('bug_controls_shifter_A');
  const switchRest = lightsSwitch?.position.clone();
  const leverRest = lever?.quaternion.clone();
  const throttleRest = throttle?.quaternion.clone();
  const brakeRest = brake?.quaternion.clone();
  const shiftRest = shift?.quaternion.clone();
  const quaternion = new THREE.Quaternion();
  const axisX = new THREE.Vector3(1,0,0);
  const axisZ = new THREE.Vector3(0,0,1);
  const lids = ['L','R'].flatMap(side => {
    const part = body.getObjectByName(`bug_headlight_${side}_lid_animated`);
    return part ? [{part,side,rest:part.quaternion.clone(),position:0,target:0}] : [];
  });

  function cycle() {
    selected = (selected + 1) % 3;
    return ['Headlights off.','Low beam.','High beam.'][selected];
  }

  function indicate(direction) {
    signal = direction === signal ? 0 : direction;
    phaseStart = game.ticker.elapsed;
    autoCancel = false;
    return signal === -1 ? 'Left indicator.' : signal === 1 ? 'Right indicator.' : 'Indicators off.';
  }

  function update(available, animate, boost = 0) {
    const now = game.ticker.elapsed;
    const power = available ? selected : 0;
    const braking = Math.min(player.braking || 0,1);
    if (signal && Math.abs(player.steering) > 0.32) autoCancel = true;
    if (signal && autoCancel && Math.abs(player.steering) < 0.1) {
      signal = 0;
      autoCancel = false;
    }
    const phase = available && signal !== 0 && (now - phaseStart) % 0.86 < 0.47 ? signal : 0;
    const tail = available ? Math.max(braking * 1.65,power ? 0.36 : 0) : 0;
    brakeLevel.value = tail;
    boostLevel.value = available ? boost * 2.1 : 0;
    if (power !== previousPhase || tail !== levels.tail || phase !== lit) {
      levels.headlights = [0,1.5,3.55][power];
      levels.tail = tail;
      levels.left = phase === -1 ? 2.3 : 0;
      levels.right = phase === 1 ? 2.3 : 0;
      levels.gauges = power > 0 ? 0.74 : 0;
      levels.highBeam = power === 2 ? 1.25 : 0;
      levels.dashSignal = phase !== 0 ? 1.05 : 0;
      beam.intensity = [0,38,92][power];
      beam.angle = power === 2 ? 0.27 : 0.34;
      for (const {lamp,channel} of lamps.values()) if (channel !== 'tail') lamp.emissiveIntensity = levels[channel];
      previousPhase = power;
      lit = phase;
    }
    for (const lid of lids) {
      const step = 5 * game.ticker.deltaScaled;
      lid.position += THREE.MathUtils.clamp(lid.target - lid.position,-step,step);
      lid.part.quaternion.copy(lid.rest).multiply(quaternion.setFromAxisAngle(axisX,lid.position * 70 * Math.PI / 180));
    }
    if (!animate) return;
    if (lightsSwitch) lightsSwitch.position.z = switchRest.z - selected * 0.013;
    if (lever) lever.quaternion.copy(leverRest).multiply(quaternion.setFromAxisAngle(axisZ,signal * 0.23));
    if (throttle) throttle.quaternion.copy(throttleRest).multiply(quaternion.setFromAxisAngle(axisX,Math.max(player.accelerating,0) * 0.349));
    if (brake) brake.quaternion.copy(brakeRest).multiply(quaternion.setFromAxisAngle(axisX,braking * 0.349));
    if (shift) shift.quaternion.copy(shiftRest).multiply(quaternion.setFromAxisAngle(axisX,player.accelerating < -0.01 ? -0.24 : 0));
  }

  return {
    lightsSwitch, lever, cycle, indicate, update, lids,
    setBoostColor(hex) { if (hex) boostColor.value.set(hex); else boostColor.value.copy(factoryBoost); },
    describe:() => ({headlights:selected,indicator:signal,originalGlowMaterials:lamps.size,
      boostBrightness:boostLevel.value,boostColor:'#' + boostColor.value.getHexString(),tailBrightness:brakeLevel.value,
      eyelids:lids.map(({position}) => position)}),
  };
}
