import {CanvasTexture, LinearFilter, Vector3} from 'three/webgpu';

const lineHeight = 39;
const padding = 5;

export function applyRoadLabel(mesh, lines) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  const fonts = lines.map((_, index) => `${index === 0 ? 700 : 500} 35px Arial, sans-serif`);
  const widths = lines.map((line, index) => {
    context.font = fonts[index];
    return Math.ceil(context.measureText(line).width) + padding * 2;
  });

  canvas.width = Math.max(...widths);
  canvas.height = (lineHeight + 2) * lines.length;
  context.textBaseline = 'middle';
  lines.forEach((line, index) => {
    const top = index * (lineHeight + 2);
    // The upstream material reads green as backing and red as luminous type.
    context.fillStyle = '#0f0';
    context.fillRect(0, top, widths[index], lineHeight);
    context.fillStyle = '#f00';
    context.font = fonts[index];
    context.fillText(line, padding, top + lineHeight / 2 + 1);
  });

  // Retain the authored orientation and the edge nearest the rising stone.
  const oldHalfWidth = mesh.scale.x;
  mesh.scale.z = lines.length * .148;
  mesh.scale.x = mesh.scale.z * canvas.width / canvas.height;
  mesh.position.add(new Vector3(mesh.scale.x - oldHalfWidth, 0, 0).applyQuaternion(mesh.quaternion));

  const image = new CanvasTexture(canvas);
  image.flipY = false;
  image.minFilter = LinearFilter;
  image.generateMipmaps = false;
  return image;
}

export function roadYear(stops, positionZ) {
  if (positionZ >= stops[0].origin.z) return stops[0].year;
  for (let index = 1; index < stops.length; index++) {
    const preceding = stops[index - 1];
    const next = stops[index];
    if (positionZ < next.origin.z) continue;
    const fraction = (preceding.origin.z - positionZ) / (preceding.origin.z - next.origin.z);
    return Math.floor(preceding.year + fraction * (next.year - preceding.year));
  }
  return stops.at(-1).year;
}
