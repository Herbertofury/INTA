const source = (kind, label, url) => Object.freeze({kind, label, url});

export const OCEAN_PLANET_EXHIBIT = Object.freeze({
  id: 'ocean-planet-1995',
  title: 'Ocean Planet (1995)',
  year: 1995,
  category: 'Knowledge & Discovery',
  tags: Object.freeze(['Internet History']),
  availability: 'records-only',
  description: 'From orbit to the Pacific seafloor, this NASA computer animation was made for a Smithsonian exhibition. Its companion site was one of the Smithsonian’s first websites.',
  credits: 'Visualization: Dave Pape. Science: Gene Feldman. Companion website: Gene C. Feldman with curator Judith Gradwohl.',
  archiveNote: 'The Smithsonian finding aid points to an April 2015 capture of the 1995 website. Some elements may be missing or broken.',
  sources: Object.freeze([
    source('animation-record', 'View NASA’s animation record', 'https://science.nasa.gov/svs/ocean-planet-final-version-with-credits/'),
    source('archive-record', 'Read the Smithsonian website archive record', 'https://sova.si.edu/record/sia.fa15-248'),
  ]),
});


export const MICRO_HOUSE_EXHIBIT = Object.freeze({
  id: 'micro-house-technical-library-1994',
  title: 'Micro House Technical Library (1994)',
  year: 1994,
  category: 'Knowledge & Discovery',
  tags: Object.freeze(['Hardware History', 'Colorado Computing']),
  availability: 'records-only',
  description: 'In the 1990s, Boulder’s Micro House condensed PC hardware manuals into a CD-ROM reference. Repair technicians could look up motherboards, storage controllers and expansion cards without keeping every original manual.',
  credits: 'Micro House International, Boulder, Colorado.',
  archiveNote: 'Historical reference only. No original CD-ROM, software download or interactive emulation is hosted here.',
  sources: Object.freeze([
    source('period-advertisement', 'See the 1994 advertisement', 'https://www.worldradiohistory.com/Archive-Modern-Electronics/Micro-Computer-1994-11-12.pdf#page=116'),
    source('museum-record', 'Explore Denver’s computer collection', 'https://denhac.org/wiki/computer-museum#computer-systems'),
  ]),
});

export function validateMuseumExhibit(exhibit) {
  if (!exhibit || typeof exhibit.id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*-\d{4}$/.test(exhibit.id)
    || !Number.isInteger(exhibit.year) || !exhibit.id.endsWith(`-${exhibit.year}`)
    || exhibit.availability !== 'records-only') throw new TypeError('Invalid exhibit identity or availability');
  const nonblank = value => typeof value === 'string' && Boolean(value.trim());
  if (!['title', 'category', 'description', 'credits', 'archiveNote'].every(key => nonblank(exhibit[key]))
    || !Array.isArray(exhibit.tags) || !exhibit.tags.length || !exhibit.tags.every(nonblank)
    || new Set(exhibit.tags).size !== exhibit.tags.length) throw new TypeError('Invalid exhibit text metadata');
  const kinds = exhibit.id === MICRO_HOUSE_EXHIBIT.id
    ? ['period-advertisement', 'museum-record']
    : ['animation-record', 'archive-record'];
  if (!Array.isArray(exhibit.sources) || exhibit.sources.length !== 2
    || exhibit.sources[0]?.kind !== kinds[0] || exhibit.sources[1]?.kind !== kinds[1]
    || exhibit.sources[0].url === exhibit.sources[1].url) throw new TypeError('Expected distinct source records in the required order');
  for (const item of exhibit.sources) {
    if (!nonblank(item.label) || typeof item.url !== 'string') throw new TypeError('Invalid exhibit source');
    const url = new URL(item.url);
    if (url.protocol !== 'https:' || url.username || url.password || url.href !== item.url) {
      throw new TypeError('Expected a canonical public HTTPS source URL');
    }
  }
  return exhibit;
}

const escaped = value => value.replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

export function renderMuseumExhibit(exhibit = OCEAN_PLANET_EXHIBIT) {
  validateMuseumExhibit(exhibit);
  const id = exhibit.id;
  const [firstRecord, secondRecord] = exhibit.sources;
  const link = item => `<a href="${escaped(item.url)}">${escaped(item.label)}</a>`;
  return `<article aria-labelledby="${id}-title">
  <h2 id="${id}-title">${escaped(exhibit.title)}</h2>
  <p>${escaped(exhibit.category)} · ${exhibit.tags.map(escaped).join(' · ')}</p>
  <p>${escaped(exhibit.description)}</p>
  <ul aria-label="Source records">
    <li>${link(firstRecord)}</li>
    <li>${link(secondRecord)} <p>${escaped(exhibit.archiveNote)}</p></li>
  </ul>
  <p>${escaped(exhibit.credits)}</p>
</article>`;
}
