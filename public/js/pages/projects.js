import { bootPage } from '../lib/layout.js';
import { initListing } from '../lib/listing.js';
import { projectCard, projectModal, skeletonCards } from '../lib/render.js';

await bootPage();
initListing({
  source: 'projects', idKey: 'slug', titleKey: 'title', noun: 'projects', grid: 'cards', skeleton: skeletonCards(6),
  search: (p) => [p.title, p.summary, p.category, ...(p.tech || [])].join(' '),
  chips: { label: 'Category', get: (p) => p.category },
  select: { label: 'Technology', get: (p) => p.tech || [] },
  sorts: [
    { id: 'featured', label: 'Featured first', fn: (a, b) => 0 },
    { id: 'newest', label: 'Newest added', fn: (a, b) => b.created_at.localeCompare(a.created_at) },
    { id: 'oldest', label: 'Oldest added', fn: (a, b) => a.created_at.localeCompare(b.created_at) },
    { id: 'az', label: 'A → Z', fn: (a, b) => a.title.localeCompare(b.title) },
  ],
  card: projectCard, modal: projectModal, trackType: 'project_view',
});
