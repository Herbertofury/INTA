import { heightRange, randomAt, resolution, sampleGround, size, tileSize } from './inta-coast-layout.js';

const textureSize = 512;
const pixels = new Uint8Array(textureSize ** 2 * 4);
const heights = new Float32Array((resolution + 1) ** 2);
const half = size / 2;
const channel = value => Math.round(Math.max(0, Math.min(1, value)) * 255);
for (let z = 0; z < textureSize; z++) {
  for (let x = 0; x < textureSize; x++) {
    const cell = sampleGround((x + .5) / textureSize * size - half, (z + .5) / textureSize * size - half);
    const index = (z * textureSize + x) * 4;
    pixels[index] = channel(cell.paving);
    pixels[index + 1] = channel(cell.grass);
    pixels[index + 2] = channel(-cell.height / 2.4);
    pixels[index + 3] = channel((cell.height - heightRange[0]) / (heightRange[1] - heightRange[0]));
  }
}
for (let z = 0; z <= resolution; z++) {
  for (let x = 0; x <= resolution; x++) {
    heights[z * (resolution + 1) + x] = sampleGround(x / resolution * size - half, z / resolution * size - half).height;
  }
}

const tiles = [];
for (let row = 0; row < size / tileSize; row++) {
  for (let column = 0; column < size / tileSize; column++) {
    const random = randomAt(20313 + column * 4117 + row * 733);
    const x0 = column * tileSize - half, z0 = row * tileSize - half;
    const tile = { x: x0 + tileSize / 2, z: z0 + tileSize / 2, trees: [], scrub: [] };
    for (let i = 0; i < 42; i++) {
      const x = x0 + (i % 6 + .18 + random() * .65) * (tileSize / 6);
      const z = z0 + (Math.floor(i / 6) + .18 + random() * .65) * (tileSize / 7);
      const cell = sampleGround(x, z);
      const grove = Math.sin(x * .087 + z * .038) * Math.cos(z * .12 - x * .035);
      if (cell.height < -.09 || cell.roadEdge < 2.6 || cell.plazaEdge < 1.7) continue;
      if (cell.grass > .8 && random() < .33 + .31 * grove) {
        const tone = random();
        tile.trees.push([x, cell.height, z, .43 + random() * .39, random() * Math.PI * 2, tone < .51 ? 'oak' : tone < .84 ? 'birch' : 'cherry']);
      } else if (random() < .52) {
        tile.scrub.push([x, cell.height, z, .50 + random() * .70, random() * Math.PI * 2]);
      }
    }
    tiles.push(tile);
  }
}

postMessage({ pixels, heights, tiles, textureSize }, [pixels.buffer, heights.buffer]);
