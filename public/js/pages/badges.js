import { bootPage } from '../lib/layout.js';
import { initListing } from '../lib/listing.js';
import { badgeCard, badgeModal, skeletonCards } from '../lib/render.js';

await bootPage();
initListing({
  source: 'badges', idKey: 'id', titleKey: 'name', noun: 'badges', grid: 'cards cards-badges', skeleton: skeletonCards(10, 'badge'),
  search: (b) => [b.name, b.issuer, b.description, ...(b.skills || [])].join(' '),
  chips: { label: 'Issuer', get: (b) => b.issuer },
  select: { label: 'Skill', get: (b) => b.skills || [] },
  sorts: [
    { id: 'recent', label: 'Most recent first', fn: () => 0 },
    { id: 'oldest', label: 'Oldest first', fn: (a, b) => (a.issued_on || '9').localeCompare(b.issued_on || '9') },
    { id: 'az', label: 'A → Z', fn: (a, b) => a.name.localeCompare(b.name) },
  ],
  card: badgeCard, modal: badgeModal, modalWide: true, trackType: 'badge_view',
});
