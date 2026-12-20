import { bootPage } from '../lib/layout.js';
import { initListing } from '../lib/listing.js';
import { experienceItem, experienceModal, skeletonCards } from '../lib/render.js';

await bootPage();
initListing({
  source: 'experience', idKey: 'id', titleKey: 'role', noun: 'experience', grid: 'timeline', skeleton: `<div class="cards">${skeletonCards(2)}</div>`,
  search: (e) => [e.role, e.company, e.description, ...(e.tech || [])].join(' '),
  chips: { label: 'Type', get: (e) => e.kind },
  select: { label: 'Technology', get: (e) => e.tech || [] },
  sorts: [
    { id: 'recent', label: 'Most recent first', fn: () => 0 },
    { id: 'az', label: 'A → Z', fn: (a, b) => a.role.localeCompare(b.role) },
  ],
  card: experienceItem, modal: experienceModal,
});
