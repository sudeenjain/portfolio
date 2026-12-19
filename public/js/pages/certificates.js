import { bootPage } from '../lib/layout.js';
import { initListing } from '../lib/listing.js';
import { certCard, certModal, skeletonCards } from '../lib/render.js';

await bootPage();
initListing({
  source: 'certificates', idKey: 'id', titleKey: 'title', noun: 'certificates', grid: 'cards', skeleton: skeletonCards(6, 'cert'),
  search: (c) => [c.title, c.issuer, c.category, c.description].join(' '),
  chips: { label: 'Category', get: (c) => c.category },
  select: { label: 'Issuer', get: (c) => (c.issuer ? [c.issuer] : []) },
  sorts: [
    { id: 'order', label: 'My order', fn: () => 0 },
    { id: 'newest', label: 'Newest issued', fn: (a, b) => (b.issued_on || '').localeCompare(a.issued_on || '') },
    { id: 'oldest', label: 'Oldest issued', fn: (a, b) => (a.issued_on || '9').localeCompare(b.issued_on || '9') },
    { id: 'az', label: 'A → Z', fn: (a, b) => a.title.localeCompare(b.title) },
  ],
  card: certCard, modal: certModal, modalWide: true, trackType: 'certificate_view',
});
