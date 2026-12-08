import {useEffect} from 'react';
import {SYSTEM_UNIT_PARTS} from '@/data/systemUnitComponents';
import {findNodeByIndex} from '@/utils/getMeshCenter';

const slot = {case:'case', motherboard:'motherboard', cpu:'cpu', ram:'memory', 'm2-ssd':'bootStorage', ssd:'bootStorage', gpu:'gpu', radiator:'cooler', pump:'cooler', psu:'powerSupply'};
export function useTowerState(model) {
  useEffect(() => {
    const groups = SYSTEM_UNIT_PARTS.flatMap(part => part.nodes.map(index => {
      const node = findNodeByIndex(model, index);
      return node && {node, slot:slot[part.id], origin:node.position.clone()};
    })).filter(Boolean);
    function apply(state) {
      const missing = new Set(state?.missing || []);
      groups.forEach(({node, slot, origin}, i) => {
        node.visible = !missing.has(slot);
        node.position.copy(origin);
        if (state?.explode) {
          // Separate in the model's world coordinates, then restore local space.
          const point = node.parent.localToWorld(origin.clone());
          point.x += (i % 2 ? 1 : -1) * 0.12;
          point.y += (i % 4) * 0.06;
          node.position.copy(node.parent.worldToLocal(point));
        }
      });
    }
    function receive(event) {
      if (event.origin === location.origin && event.source === parent && event.data?.type === 'inta:anatomy') apply(event.data);
    }
    addEventListener('message', receive);
    parent.postMessage({type:'inta:anatomy-ready'}, location.origin);
    return () => removeEventListener('message', receive);
  }, [model]);
}
