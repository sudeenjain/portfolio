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
    { id: 'recent', label: 'Most recent first', fn: () => 0 },
    { id: 'featured', label: 'Featured first', fn: (a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0) },
    { id: 'oldest', label: 'Oldest first', fn: (a, b) => (a.project_date || a.created_at || '').localeCompare(b.project_date || b.created_at || '') },
    { id: 'az', label: 'A → Z', fn: (a, b) => a.title.localeCompare(b.title) },
  ],
  card: projectCard, modal: projectModal, trackType: 'project_view',
});
