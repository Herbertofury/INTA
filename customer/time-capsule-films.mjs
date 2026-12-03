import {AVAILABLE_FILMS} from './time-capsule-availability.mjs';

export const FILM_RELEASE = 'https://github.com/Herbertofury/INTA/releases/download/time-capsule-films-v1/';

const animusic = [
  'Pipe Dream', 'Starship Groove', 'Pogo Sticks', 'Resonant Chamber', 'Cathedral Pictures',
  'Pipe Dream 2', 'Fiber Bundles', 'Gyro Drums', 'Heavy Light',
];

const eyewitnessSeasons = [
  ['Amphibian', 'Bird', 'Cat', 'Dinosaur', 'Dog', 'Elephant', 'Fish', 'Horse', 'Insect', 'Jungle', 'Reptile', 'Shark', 'Skeleton'],
  ['Ape', 'Arctic and Antarctic', 'Butterfly and Moth', 'Desert', 'Mammal', 'Pond and River', 'Prehistoric Life', 'Rock and Mineral', 'Seashore', 'Shell', 'Tree', 'Volcano', 'Weather'],
  ['Bear', 'Flight', 'Human Machine', 'Island', 'Life', 'Monster', 'Mountain', 'Natural Disasters', 'Ocean', 'Planets', 'Plant', 'Sight', 'Survival'],
];

export const FILM_CANDIDATES = Object.freeze([
  {id: 'minds-eye-1990', title: "The Mind's Eye: A Computer Animation Odyssey", collection: 'minds-eye',
    credits: '1990 · Jan Nickman · Music by James Reynolds · VHS transfer'},
  {id: 'dk-museum-opening', title: 'Eyewitness museum opening', collection: 'dk-eyewitness',
    credits: 'DK Vision · Music by Guy Michelmore'},
  ...animusic.map((title, index) => ({
    id: `animusic-${String(index + 1).padStart(2, '0')}-${title.toLowerCase().replaceAll(' ', '-')}`,
    title, collection: 'animusic-hd', credits: 'Animusic HD · 2010 Blu-ray · Animusic',
  })),
  ...eyewitnessSeasons.flatMap((titles, season) => titles.map((title, episode) => ({
    id: 'dk-' + title.toLowerCase().replaceAll(' ', '-'),
    title,
    collection: 'dk-eyewitness',
    credits: 'DK Vision · Season ' + (season + 1) + ' · Episode ' + (episode + 1),
  }))),
].map(item => Object.freeze({...item, kind: 'video', src: `time-capsule-media/${item.id}.mp4`,
  poster: `assets/time-capsule/${item.id}.jpg`})));

const available = new Set(AVAILABLE_FILMS);
export const FILMS = Object.freeze(FILM_CANDIDATES.filter(item => available.has(item.id)));

export function filmSource(item, hostname) {
  // The static Pages mirror has no Worker. Its player uses the same immutable release.
  return hostname === 'herbertofury.github.io' ? FILM_RELEASE + item.id + '.mp4' : item.src;
}
