import * as THREE from 'three/webgpu';

const views = [
  ['overhead', 'Top-down'],
  ['chase', 'Chase'],
  ['cockpit', 'Driver’s view'],
  ['hood', 'Hood'],
  ['bumper', 'Bumper'],
];
const extraViews = [
  ['cinematic', 'Cinematic'],
  ['inspect', 'Vehicle inspection'],
  ['free', 'Free camera'],
  ['photo', 'Photo mode'],
];
const driveCameras = {
  cockpit: { point: [0.34, 0.65, 0.28], fov: 68 },
  hood: { point: [1.13, 0.66, 0], fov: 65 },
  bumper: { point: [1.56, -0.14, 0], fov: 70 },
};

export function installPerspectives(game, activeVehicle) {
  const toolbar = document.querySelector('[data-inta-perspectives]');
  const viewButton = toolbar.querySelector('[data-inta-view]');
  const walkingButton = toolbar.querySelector('[data-inta-walk]');
  const photoButton = toolbar.querySelector('[data-inta-photo]');
  const lockMouse = toolbar.querySelector('[data-inta-pointer-lock]');
  const cameraSelect = document.querySelector('[data-inta-camera-select]');
  const fovControl = document.querySelector('[data-inta-camera-fov]');
  const sensitivityControl = document.querySelector('[data-inta-camera-sensitivity]');
  const touch = document.querySelector('[data-inta-walk-pad]');
  const status = document.querySelector('[data-inta-perspective-status]');
  const { player, physicalVehicle: vehicle, RAPIER, view } = game;
  const { world } = game.physics;
  const camera = view.camera;
  const carBody = vehicle.chassis.physical.body;
  const baseFov = camera.fov;
  const baseNear = camera.near;
  const target = new THREE.Vector3();
  const desired = new THREE.Vector3();
  const heading = new THREE.Vector3();
  const sideways = new THREE.Vector3();
  const castDirection = new THREE.Vector3();
  const smoothed = new THREE.Vector3();
  const walkingPosition = new THREE.Vector3();
  const movement = new THREE.Vector3();
  const walkingVelocity = new THREE.Vector3();
  const orientation = new THREE.Quaternion();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const height = 1.67;
  const capsuleHalfLength = 0.48;
  const capsuleRadius = 0.25;
  const standingShape = new RAPIER.Capsule(capsuleHalfLength, capsuleRadius);
  const crouchHalfLength = 0.23;
  const crouchingShape = new RAPIER.Capsule(crouchHalfLength, capsuleRadius);
  const crouchDelta = capsuleHalfLength - crouchHalfLength;
  const unchangedRotation = {x:0,y:0,z:0,w:1};
  const flags = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
  const settingsKey = 'inta:free-roam:camera';
  const freeModes = new Set(['free', 'photo']);
  const preferredViews = new Set([...views.map(([id]) => id), 'cinematic']);
  const touchActions = new Map();
  let mode = 'overhead';
  let foot;
  let yaw = 0;
  let pitch = 0;
  let verticalSpeed = 0;
  let jumpHeld = false;
  let jumpWindow = 0;
  let groundWindow = 0;
  let snap = true;
  let pointer;
  let photoPending = false;
  let controllerPressAt = 0;
  let crouchKey = false;
  let controls;
  try { controls = JSON.parse(localStorage.getItem(settingsKey)) ?? {}; } catch { controls = {}; }
  let preferred = preferredViews.has(controls.view) ? controls.view : 'overhead';
  const fovOffset = Number.isFinite(controls.fov) ? THREE.MathUtils.clamp(controls.fov, -15, 20) : 0;
  const sensitivity = Number.isFinite(controls.sensitivity) ? THREE.MathUtils.clamp(controls.sensitivity, 0.3, 2.5) : 1;
  fovControl.value = fovOffset;
  sensitivityControl.value = sensitivity;
  for (const [id, label] of [...views, ...extraViews]) cameraSelect.add(new Option(label, id));
  function saveControls() {
    try {
      localStorage.setItem(settingsKey, JSON.stringify({view:preferred, fov:Number(fovControl.value), sensitivity:Number(sensitivityControl.value)}));
    } catch { /* Camera controls are still usable without saved preferences. */ }
  }
  fovControl.addEventListener('input', saveControls);
  sensitivityControl.addEventListener('input', saveControls);

  const isPaused = () => Boolean(game.modals.current || game.menu.current?.isOpen || document.querySelector('dialog:modal') ||
    !(game.inputs.filters.has('wandering') || game.inputs.filters.has('racing')));
  const value = name => {
    if (touchActions.has(name)) return 1;
    const action = game.inputs.actions.get(name);
    return action?.active ? action.value : 0;
  };
  const coarsePointer = matchMedia('(pointer: coarse)');
  const forward = () => heading.set(Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.sin(yaw) * Math.cos(pitch));

  function announce() {
    view.intaPerspective = foot ? 'walking' : mode;
    const label = foot ? 'On foot' : [...views, ...extraViews].find(([id]) => id === mode)[1];
    viewButton.textContent = label;
    viewButton.setAttribute('aria-label', `Camera: ${label}. Change view`);
    viewButton.disabled = Boolean(foot);
    cameraSelect.disabled = Boolean(foot);
    cameraSelect.value = mode;
    photoButton.hidden = Boolean(foot) || mode !== 'photo';
    lockMouse.hidden = !foot || typeof game.canvasElement.requestPointerLock !== 'function';
    walkingButton.textContent = foot ? 'Enter vehicle' : 'Exit vehicle';
    touch.hidden = !foot;
    status.textContent = foot ? 'WASD to move, Shift to run, Space to jump. Click the view to look around.' : `${label} camera`;
    if (!foot && mode === 'overhead') {
      camera.fov = baseFov;
      camera.near = baseNear;
      camera.updateProjectionMatrix();
    }
  }

  function chooseView() {
    if (foot || isPaused()) return;
    const current = views.findIndex(([id]) => id === mode);
    setView(views[(current + 1) % views.length][0]);
  }

  function setView(next) {
    mode = next;
    if (preferredViews.has(mode) && preferred !== mode) {
      preferred = mode;
      saveControls();
    }
    player.intaParkedCamera = mode === 'photo' || mode === 'inspect';
    const orbit = freeModes.has(mode) || mode === 'inspect';
    view.setMode(orbit ? view.constructor.MODE_FREE : view.constructor.MODE_DEFAULT);
    if (orbit) {
      const position = vehicle.position;
      const distance = mode === 'inspect' ? 4.2 : 9;
      view.freeMode.setLookAt(position.x + distance, position.y + distance * 0.55, position.z + distance,
        position.x, position.y - 0.1, position.z, false);
    }
    yaw = 0;
    pitch = 0;
    snap = true;
    announce();
  }

  function returnToVehicle() {
    if (!foot) return;
    world.removeCharacterController(foot.controller);
    world.removeRigidBody(foot.body);
    foot = null;
    if (document.pointerLockElement === game.canvasElement) document.exitPointerLock();
    player.intaOnFoot = false;
    touchActions.clear();
    yaw = 0;
    pitch = 0;
    snap = true;
    announce();
  }

  function toggleWalking() {
    if (isPaused()) return;
    if (foot) {
      if (vehicle.speed > 2.25) {
        status.textContent = 'Wait for the vehicle to stop before getting in.';
        return;
      }
      if (vehicle.position.distanceTo(walkingPosition) > 3.5) {
        status.textContent = 'Move closer to the driver’s side to enter.';
        return;
      }
      returnToVehicle();
      return;
    } else {
      if (view.freeMode.enabled) setView('overhead');
      if (vehicle.speed > 2.25) {
        status.textContent = 'Stop the vehicle before getting out.';
        return;
      }
      const safeExit = [-1.62,1.62].some(side => {
        const step = target.set(0,0,side).applyQuaternion(vehicle.quaternion);
        const distance = Math.hypot(step.x,step.z);
        const carBlock = castDirection.set(step.x,0,step.z).normalize();
        if (world.castRay(new RAPIER.Ray(vehicle.position,carBlock),distance,true,flags,undefined,undefined,carBody)) return false;
        desired.copy(vehicle.position).add(step);
        const ground = world.castRay(new RAPIER.Ray(desired,{x:0,y:-1,z:0}),2.4,true,flags,undefined,undefined,carBody);
        if (!ground) return false;
        desired.y += capsuleHalfLength + capsuleRadius + 0.06 - ground.timeOfImpact;
        return !world.intersectionWithShape(desired,unchangedRotation,standingShape,flags,undefined,undefined,carBody);
      });
      if (!safeExit) {
        status.textContent = 'Park beside a clear, level spot to get out.';
        return;
      }
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(...desired.toArray()));
      const collider = world.createCollider(RAPIER.ColliderDesc.capsule(capsuleHalfLength, capsuleRadius), body);
      const controller = world.createCharacterController(0.035);
      controller.enableAutostep(0.31, 0.2, false);
      controller.enableSnapToGround(0.24);
      controller.setMaxSlopeClimbAngle(Math.PI * 0.26);
      controller.setApplyImpulsesToDynamicBodies(true);
      controller.setCharacterMass(0.85);
      foot = { body, collider, controller, crouched:false, swimming:false };
      player.intaOnFoot = true;
      walkingPosition.copy(desired);
      yaw = Math.atan2(-vehicle.forward.z, vehicle.forward.x);
      pitch = 0;
      verticalSpeed = 0;
      walkingVelocity.set(0,0,0);
      jumpHeld = false;
      jumpWindow = groundWindow = 0;
    }
    snap = true;
    announce();
  }

  function moveWalker() {
    if (!foot && mode !== 'photo' && mode !== 'inspect') return;
    player.accelerating = 0;
    player.steering = 0;
    player.boosting = 0;
    player.braking = 1;
    if (!foot || isPaused()) return;
    const dt = Math.min(game.ticker.deltaScaled, 0.04);
    const pad = game.inputs.gamepad.joysticks?.left;
    const moving = value('forward') - value('backward') || -(pad?.safeY ?? 0);
    const strafing = value('right') - value('left') || (pad?.safeX ?? 0);
    const running = value('boost') > 0;
    const jump = value('suspensions') > 0;
    const position = foot.body.translation();
    const waterLevel = game.water.surfaceElevation;
    foot.swimming = false;
    if (position.y < waterLevel + 0.62) {
      const origin = {x:position.x,y:waterLevel + 0.1,z:position.z};
      const submergedGround = world.castRay(new RAPIER.Ray(origin, {x:0,y:-1,z:0}), 1.05, true,
        flags, undefined, foot.collider, foot.body);
      foot.swimming = !submergedGround;
    }
    const crouch = !foot.swimming && (crouchKey || value('brake') > 0);
    if (crouch !== foot.crouched) {
      const newCenter = desired.copy(position);
      newCenter.y += crouch ? -crouchDelta : crouchDelta;
      const blocked = !crouch && !foot.swimming && world.intersectionWithShape(
        target.copy(newCenter).addScaledVector(THREE.Object3D.DEFAULT_UP, 0.035), unchangedRotation,
        standingShape, flags, undefined, foot.collider, foot.body);
      if (!blocked) {
        foot.crouched = crouch;
        foot.collider.setShape(crouch ? crouchingShape : standingShape);
        foot.body.setTranslation(newCenter, true);
      }
    }
    const grounded = foot.controller.computedGrounded();
    groundWindow = grounded && verticalSpeed <= 0 ? 0.09 : Math.max(0,groundWindow-dt);
    jumpWindow = jump && !jumpHeld ? 0.13 : Math.max(0,jumpWindow-dt);
    if (foot.swimming) {
      const rise = (waterLevel - 0.38 - position.y) * 8;
      verticalSpeed = THREE.MathUtils.clamp((verticalSpeed + rise * dt) * Math.exp(-4 * dt), -2.8, 2.8);
    } else if (groundWindow && jumpWindow) {
      verticalSpeed = 4.65;
      groundWindow = jumpWindow = 0;
    } else if (grounded && verticalSpeed <= 0) verticalSpeed = -0.6;
    else verticalSpeed = Math.max(-18, verticalSpeed - 9.81 * dt);
    jumpHeld = jump;
    const speed = foot.swimming ? 2.3 : foot.crouched ? 1.65 : running ? 5.3 : 3.1;
    forward().setY(0).normalize();
    sideways.set(-heading.z, 0, heading.x);
    movement.copy(heading).multiplyScalar(moving).addScaledVector(sideways, strafing);
    if (movement.lengthSq() > 1) movement.normalize();
    movement.multiplyScalar(speed);
    const response = movement.lengthSq() > 0 ? (grounded ? 23 : 10) : 30;
    walkingVelocity.lerp(movement,1-Math.exp(-response*dt));
    movement.copy(walkingVelocity).multiplyScalar(dt).setY(verticalSpeed*dt);
    foot.controller.computeColliderMovement(foot.collider, movement, flags);
    walkingPosition.copy(foot.body.translation()).add(foot.controller.computedMovement());
    foot.body.setNextKinematicTranslation(walkingPosition);
  }

  function cameraPose() {
    if (!foot && mode === 'overhead') return;
    if (freeModes.has(mode) || mode === 'inspect') {
      const fov = 54 + Number(fovControl.value);
      if (camera.fov !== fov) {
        camera.fov = fov;
        camera.near = 0.085;
        camera.updateProjectionMatrix();
      }
      return;
    }
    if (foot) {
      const eyeOffset = height - capsuleHalfLength - capsuleRadius - (foot.crouched ? 0.22 : 0);
      desired.copy(foot.body.translation()).addScaledVector(THREE.Object3D.DEFAULT_UP,eyeOffset);
      target.copy(desired).add(forward());
    } else if (mode === 'chase' || mode === 'cinematic') {
      target.copy(vehicle.position).y += 0.4;
      const angle = mode === 'cinematic' ? yaw + 1.15 + (reducedMotion.matches ? 0 : Math.sin(game.ticker.elapsed * 0.22) * 0.8) : yaw;
      const distance = mode === 'cinematic' ? 10.1 : 6.6;
      castDirection.set(-Math.cos(angle), 0.38 + pitch * 0.2, Math.sin(angle)).normalize().applyQuaternion(orientation.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, Math.atan2(-vehicle.forward.z, vehicle.forward.x)));
      const hit = world.castRay(new RAPIER.Ray(target, castDirection), distance, true, flags, undefined, undefined, carBody);
      desired.copy(target).addScaledVector(castDirection, hit ? Math.max(0.65, hit.timeOfImpact - 0.22) : distance);
      if (mode === 'chase') target.addScaledVector(vehicle.forward, 2.15);
    } else {
      const preset = activeVehicle()?.cameras?.[mode] ?? driveCameras[mode];
      desired.fromArray(preset.point).applyQuaternion(vehicle.quaternion).add(vehicle.position);
      const lean = pitch + (preset.pitch ?? 0);
      heading.set(Math.cos(yaw) * Math.cos(lean), Math.sin(lean), -Math.sin(yaw) * Math.cos(lean)).applyQuaternion(vehicle.quaternion);
      target.copy(desired).add(heading);
    }
    const fov = (foot ? 72 : mode === 'chase' ? 56 : mode === 'cinematic' ? 44 :
      (activeVehicle()?.cameras?.[mode] ?? driveCameras[mode]).fov) + Number(fovControl.value);
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.near = 0.055;
      camera.updateProjectionMatrix();
    }
    if (foot) {
      const eyeResponse = snap || reducedMotion.matches ? 1 : 1-Math.exp(-game.ticker.delta*24);
      smoothed.set(desired.x,THREE.MathUtils.lerp(smoothed.y,desired.y,eyeResponse),desired.z);
      target.copy(smoothed).add(forward());
    } else if (snap || reducedMotion.matches || (mode !== 'chase' && mode !== 'cinematic') || smoothed.distanceToSquared(desired) > 25) smoothed.copy(desired);
    else smoothed.lerp(desired, 1 - Math.exp(-game.ticker.delta * 22));
    snap = false;
    camera.position.copy(smoothed);
    camera.up.set(0, 1, 0);
    camera.lookAt(target);
    camera.updateMatrixWorld();
  }

  function look(dx, dy) {
    const rate = Number(sensitivityControl.value);
    yaw -= dx * 0.006 * rate;
    pitch = THREE.MathUtils.clamp(pitch - dy * 0.005 * rate, -1.13, 1.13);
    if (!foot && mode !== 'chase') yaw = THREE.MathUtils.clamp(yaw, -1.48, 1.48);
  }

  const canvas = game.canvasElement;
  const mouseLocked = () => document.pointerLockElement === canvas;
  function captureMouse() {
    if (!foot || mouseLocked() || coarsePointer.matches || typeof canvas.requestPointerLock !== 'function') return;
    canvas.focus({preventScroll:true});
    try {
      canvas.requestPointerLock()?.catch(() => { status.textContent = 'Drag the view to look around.'; });
    } catch { status.textContent = 'Drag the view to look around.'; }
  }
  function interactAhead(event) {
    const bounds = canvas.getBoundingClientRect();
    activeVehicle()?.interact({clientX:bounds.x+bounds.width/2,clientY:bounds.y+bounds.height/2,shiftKey:event.shiftKey},camera);
  }
  canvas.addEventListener('pointerdown', event => {
    if (view.freeMode.enabled || (!foot && mode === 'overhead') || isPaused() || event.button !== 0) return;
    if (mouseLocked()) return;
    const adjust = activeVehicle()?.adjustment(event,camera);
    pointer = { id:event.pointerId, x:event.clientX, y:event.clientY,
      startX:event.clientX, startY:event.clientY, adjust, steps:0 };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointerup', event => {
    if ((!pointer || !pointer.dragged) && event.button === 0 && !isPaused()) {
      if (foot && event.pointerType === 'mouse' && !mouseLocked()) captureMouse();
      else if (mouseLocked()) interactAhead(event);
      else activeVehicle()?.interact(event,camera);
    }
  });
  canvas.addEventListener('pointermove', event => {
    if (foot && document.pointerLockElement === canvas) {
      if (!isPaused()) look(event.movementX,event.movementY);
      return;
    }
    if (pointer?.id !== event.pointerId) {
      if (!isPaused()) activeVehicle()?.hover(event,camera);
      return;
    }
    pointer.dragged ||= Math.hypot(event.clientX - pointer.startX, event.clientY - pointer.startY) > 5;
    if (pointer.adjust) {
      const steps = Math.trunc((event.clientX - pointer.startX - event.clientY + pointer.startY) / 14);
      if (steps !== pointer.steps) {
        pointer.adjust(steps - pointer.steps);
        pointer.steps = steps;
      }
    } else {
      if (pointer.dragged) activeVehicle()?.hover(null,camera);
      look(event.clientX - pointer.x, event.clientY - pointer.y);
    }
    pointer.x = event.clientX;
    pointer.y = event.clientY;
  });
  canvas.addEventListener('wheel', event => {
    if (mode !== 'cockpit' || isPaused()) return;
    const adjust = activeVehicle()?.adjustment(event,camera);
    if (!adjust || event.deltaY === 0) return;
    event.preventDefault();
    adjust(-Math.sign(event.deltaY));
  }, {passive:false});
  canvas.addEventListener('lostpointercapture', () => { pointer = null; });
  canvas.addEventListener('pointerleave', () => activeVehicle()?.hover(null,camera));
  viewButton.addEventListener('click', chooseView);
  walkingButton.addEventListener('click', toggleWalking);
  cameraSelect.addEventListener('change', () => {
    if (!foot) setView(cameraSelect.value);
  });
  photoButton.addEventListener('click', () => {
    photoPending = true;
    status.textContent = 'Taking photo.';
  });
  lockMouse.addEventListener('click',captureMouse);
  document.addEventListener('pointerlockchange', () => {
    const locked = mouseLocked();
    lockMouse.textContent = locked ? 'Mouse locked' : 'Lock mouse';
    lockMouse.disabled = locked;
    document.documentElement.classList.toggle('inta-ground-aim',locked && Boolean(foot));
    if (locked) status.textContent = 'Aim at an object and press E or click. Escape releases the mouse.';
  });
  for (const button of touch.querySelectorAll('[data-inta-walk-move]')) {
    const action = button.dataset.intaWalkMove;
    button.addEventListener('pointerdown', event => {
      event.stopPropagation();
      touchActions.set(action, event.pointerId);
      button.setPointerCapture(event.pointerId);
    });
    button.addEventListener('lostpointercapture', event => {
      if (touchActions.get(action) === event.pointerId) touchActions.delete(action);
    });
  }
  document.addEventListener('keydown', event => {
    if (event.repeat || event.target.closest('button,input,select,textarea,[contenteditable="true"]')) return;
    if (event.code === 'KeyC') chooseView();
    if (event.code === 'KeyG') { toggleWalking(); if (foot) captureMouse(); }
    if (event.code === 'KeyE' && foot && !isPaused()) interactAhead(event);
    if (event.code === 'ControlLeft' || event.code === 'ControlRight') crouchKey = true;
  });
  document.addEventListener('keyup', event => {
    if (event.code === 'ControlLeft' || event.code === 'ControlRight') crouchKey = false;
  });
  window.addEventListener('blur', () => {
    crouchKey = false;
    touchActions.clear();
  });
  game.inputs.addActions([
    { name: 'intaCamera', categories: ['wandering', 'racing'], keys: ['Gamepad.r3'] },
  ]);
  game.inputs.events.on('intaCamera', action => {
    if (action.active) controllerPressAt = performance.now();
    else if (controllerPressAt > 0) {
      if (performance.now() - controllerPressAt >= 550) toggleWalking();
      else chooseView();
      controllerPressAt = 0;
    }
  });
  const respawn = player.respawn.bind(player);
  player.respawn = (...args) => {
    returnToVehicle();
    return respawn(...args);
  };
  game.ticker.events.on('tick', moveWalker, 1);
  game.ticker.events.on('tick', () => {
    if (!foot) return;
    player.position.copy(foot.body.translation());
    player.position2.set(player.position.x, player.position.z);
    view.focusPoint.trackedPosition.copy(player.position);
  }, 6);
  game.ticker.events.on('tick', () => {
    if (!foot && mode === 'overhead') return;
    const stick = game.inputs.gamepad.joysticks.right;
    if (stick?.active && !view.freeMode.enabled && !isPaused()) {
      look(stick.safeX * game.ticker.delta * 455, stick.safeY * game.ticker.delta * 455);
    }
    cameraPose();
  }, 9);
  game.ticker.events.on('tick', () => {
    if (!photoPending) return;
    photoPending = false;
    canvas.toBlob(blob => {
      if (!blob) {
        status.textContent = 'The renderer could not save this frame.';
        return;
      }
      const href = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = href;
      link.download = 'inta-free-roam.png';
      link.click();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
      status.textContent = 'Photo saved.';
    }, 'image/png');
  }, 999);
  toolbar.hidden = false;
  setView(preferred);
  return {
    describe: () => ({ mode: foot ? 'walking' : mode, camera: camera.position.toArray(), walking: Boolean(foot), crouched:foot?.crouched ?? false, swimming:foot?.swimming ?? false, yaw, pitch, locked:mouseLocked() }),
  };
}
