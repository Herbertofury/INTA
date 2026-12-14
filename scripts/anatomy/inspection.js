import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {SYSTEM_UNIT_PARTS} from '@/data/systemUnitComponents';
import {findNodeByIndex} from '@/utils/getMeshCenter';

export async function createInspection(canvas, onSelect, isCurrent, {inWorkstation = false} = {}) {
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true, alpha: true});
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, .05, 60);
  const controls = new OrbitControls(camera, canvas);
  const pick = new Map();
  const focus = new Map();
  const meshes = new Map();
  const size = new THREE.Vector2();
  const start = new THREE.Vector2();
  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const resources = new Set();
  let observer;
  let frameId;
  let viewportObserver;
  let needsDraw = false;
  let uploads;
  let interrupted = false;
  let fence;
  const builder = Boolean(canvas.closest('[data-build-stage]'));
  let inView = !builder || typeof IntersectionObserver !== 'function';
  let finishPreparation;
  const prepared = builder ? new Promise(resolve => { finishPreparation = resolve; }) : null;
  let free = false;

  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.4;
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.minPolarAngle = .22;
  controls.maxPolarAngle = Math.PI * .55;
  controls.rotateSpeed = .8;
  controls.domElement.style.touchAction = 'none';

  // The model can finish loading after a customer scrolls down or opens a request.
  // Coalesce camera changes, but don't upload textures or draw under the dialog.
  const covered = () => {
    if (builder && (document.hidden || document.querySelector('dialog[open]'))) {
      interrupted = true;
      return true;
    }
    return !inView;
  };
  const resume = () => {
    if (!needsDraw || frameId || free || covered()) return;
    frameId = requestAnimationFrame(() => {
      frameId = 0;
      const {clientWidth: width, clientHeight: height} = canvas;
      if (free || !width || !height || document.hidden || covered()) return;

      renderer.getSize(size);
      if (size.x !== width || size.y !== height) {
        renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
      }
      // Keep the normal first render for an uninterrupted view. Only on return
      // from a dialog or hidden tab, pace uploads across frames without blocking on the GPU.
      if (interrupted && uploads) {
        const gl = renderer.getContext();
        if (fence) {
          if (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) return resume();
          gl.deleteSync(fence);
          fence = undefined;
        }
        if (uploads.length) {
          renderer.initTexture(uploads.pop());
          fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          return resume();
        }
      }
      if (finishPreparation) {
        // Reveal at the final layout size before drawing, avoiding a second cold render.
        finishPreparation();
        finishPreparation = undefined;
        return resume();
      }
      uploads = undefined;
      needsDraw = false;
      renderer.render(scene, camera);
    });
  };
  const draw = () => {
    needsDraw = true;
    resume();
  };
  const resumeAfterPause = () => {
    interrupted = true;
    resume();
  };
  function dispose() {
    if (free) return;
    free = true;
    finishPreparation?.();
    cancelAnimationFrame(frameId);
    observer?.disconnect();
    viewportObserver?.disconnect();
    document.removeEventListener('close', resumeAfterPause, true);
    document.removeEventListener('visibilitychange', resumeAfterPause);
    controls.dispose();
    if (fence) renderer.getContext().deleteSync(fence);
    for (const resource of resources) resource.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
  try {
    // A whole review can finish before the model download completes.
    if (builder) {
      document.addEventListener('close', resumeAfterPause, true);
      document.addEventListener('visibilitychange', resumeAfterPause);
    }
    const {scene: model} = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
      .loadAsync(new URL('./models/system_unit_update.glb', import.meta.url).href);
    model.traverse(node => {
      if (!node.isMesh) return;
      resources.add(node.geometry);
      for (const material of [node.material].flat()) {
        resources.add(material);
        for (const value of Object.values(material)) if (value?.isTexture) resources.add(value);
      }
    });
    if (!isCurrent()) return dispose();

    const full = new THREE.Box3().setFromObject(model);
    const center = full.getCenter(new THREE.Vector3());
    const scale = 2.7 / Math.max(...full.getSize(new THREE.Vector3()).toArray());
    model.scale.multiplyScalar(scale);
    model.position.set(-center.x * scale, (inWorkstation ? 0 : .16) - full.min.y * scale, -center.z * scale);
    scene.add(model);
    model.updateMatrixWorld(true);
    const assembled = new THREE.Box3().setFromObject(model);
    const height = assembled.max.y;
    const overview = assembled.getCenter(new THREE.Vector3());
    const viewAxis = new THREE.Vector3(4.6, 2.25, 6.5).normalize();
    for (const part of SYSTEM_UNIT_PARTS) {
      const group = new THREE.Box3();
      for (const index of part.nodes) {
        const node = findNodeByIndex(model, index);
        if (!node) continue;
        group.expandByObject(node);
        if (!meshes.has(part.id)) meshes.set(part.id, []);
        meshes.get(part.id).push(node);
        if (part.id !== 'case') node.traverse(mesh => { if (mesh.isMesh) pick.set(mesh, part.id); });
      }
      if (!group.isEmpty()) focus.set(part.id, group.getCenter(new THREE.Vector3()));
    }
    if (!inWorkstation) {
    const plinth = new THREE.CylinderGeometry(1.65, 1.8, .16, 96);
    const finish = new THREE.MeshStandardMaterial({color: 0x1e272b, roughness: .57, metalness: .4});
    const rim = new THREE.MeshStandardMaterial({color: 0xa8693e, roughness: .38, metalness: .6});
    const ring = new THREE.TorusGeometry(1.65, .025, 10, 96);
    for (const resource of [plinth, finish, rim, ring]) resources.add(resource);
    scene.add(new THREE.Mesh(plinth, finish));
    const inlay = new THREE.Mesh(ring, rim);
    inlay.position.y = .06;
    inlay.rotation.x = -Math.PI / 2;
    scene.add(inlay);
    }
    scene.add(new THREE.HemisphereLight(0xffeee0, 0x9aadd0, 2.3));
    const softbox = new THREE.DirectionalLight(0xffe7c7, 3.0);
    softbox.position.set(3, 6, 4);
    const edge = new THREE.DirectionalLight(0x9cceff, 2.1);
    edge.position.set(-5, 2, -3);
    scene.add(softbox, edge);
    const focusPart = id => {
      const target = focus.get(id);
      const distance = (target && id !== 'case' ? 4.35 : inWorkstation ? height * 1.93 : Math.max(7, height * 2.9))
        * Math.max(1, .88 / Math.max(canvas.clientWidth / Math.max(canvas.clientHeight, 1), .45));
      controls.target.copy(target || overview);
      if (!target) controls.target.y *= .93;
      camera.position.copy(controls.target).addScaledVector(viewAxis, distance);
      controls.update();
      draw();
    };
    const rotate = direction => {
      const offset = camera.position.clone().sub(controls.target);
      offset.applyAxisAngle(THREE.Object3D.DEFAULT_UP, direction * Math.PI / 6);
      camera.position.copy(controls.target).add(offset);
      controls.update();
      draw();
    };
    canvas.addEventListener('pointerdown', event => start.set(event.clientX, event.clientY));
    canvas.addEventListener('pointerup', event => {
      if (start.distanceTo(pointer.set(event.clientX, event.clientY)) > 5) return;
      const rect = canvas.getBoundingClientRect();
      pointer.set(2 * (event.clientX - rect.left) / rect.width - 1, 1 - 2 * (event.clientY - rect.top) / rect.height);
      ray.setFromCamera(pointer, camera);
      const hit = ray.intersectObjects([...pick.keys()], false).find(({object}) => {
        for(let node=object;node;node=node.parent)if(!node.visible)return false;
        return true;
      });
      if (hit) onSelect(pick.get(hit.object));
    });
    if (builder) {
      uploads = Array.from(resources).filter(resource => resource.isTexture);
      if (!inView) {
        viewportObserver = new IntersectionObserver(entries => {
          inView = entries[entries.length - 1].isIntersecting;
          resume();
        });
        viewportObserver.observe(canvas);
      }
    }
    controls.addEventListener('change', draw);
    observer = new ResizeObserver(draw);
    observer.observe(canvas);
    focusPart();
    const panel = findNodeByIndex(model,2234); // GlassSide in the pinned GLB
    const physical = {motherboard:'motherboard',cpu:'cpu',ram:'memory',gpu:'gpu','m2-ssd':'bootStorage',ssd:'bootStorage',psu:'powerSupply',radiator:'cooler',pump:'cooler'};
    function configure({sideOpen = false, disconnected = []} = {}) {
      if (!inWorkstation) return;
      if (panel) panel.visible = !sideOpen;
      for (const [part, nodes] of meshes) for (const [index,node] of nodes.entries()) {
        node.visible = !disconnected.includes(physical[part]) && !(part==='ram' && index===0 && disconnected.includes('dimm'));
      }
      draw();
    }
    return {focusPart, rotate, configure, dispose, prepared};
  } catch (error) {
    dispose();
    throw error;
  }
}
