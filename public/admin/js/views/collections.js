// Field definitions for the four content collections (+ skills). One generic CRUD screen renders them all.
import { fmtDate, fmtPeriod } from '../../../js/lib/ui.js';
import { mountCrud } from '../crud.js';

const common = (nounFolder) => ({ folder: nounFolder });

export const projects = {
  recentOrder: true,
  table: 'projects', title: 'Projects', noun: 'project', subtitle: 'New projects appear first. Feature 3 to 6 to control the landing page.', hasFeatured: true,
  thumb: (r) => r.cover_url, rowTitle: (r) => r.title, rowSub: (r) => [r.project_type === 'client' ? 'Client' : 'Own', r.status === 'in-progress' ? 'In progress' : r.status === 'archived' ? 'Archived' : 'Completed', fmtDate(r.project_date, 'month'), r.category].filter(Boolean).join(' · '),
  tags: (r) => (r.project_date ? [] : ['<span class="chip" title="Without a date, the day it was added is used for ordering">No date</span>']),
  search: (r) => [r.title, r.summary, r.category, ...(r.tech || [])].join(' '), imageKeys: ['cover_url', 'gallery'],
  fields: [
    { key: 'title', label: 'Title', type: 'text', required: true, max: 160 },
    { key: 'slug', label: 'Slug (URL id)', type: 'slug', required: true, max: 100, help: 'Used in links like /projects/?v=my-project' },
    { key: 'category', label: 'Category', type: 'text', required: true, max: 60, help: 'e.g. AI / ML, Web App, Client Work' },
    { key: 'project_type', label: 'Project type', type: 'select', options: [['own', 'Own project'], ['client', 'Client project']], help: 'Shown as a badge on the site.' },
    { key: 'status', label: 'Status', type: 'select', options: [['completed', 'Completed'], ['in-progress', 'In progress'], ['archived', 'Archived']] },
    { key: 'summary', label: 'Short description', type: 'textarea', required: true, max: 500, help: 'Shown on cards.' },
    { key: 'description', label: 'Long description', type: 'textarea', max: 20000, help: 'Blank line = new paragraph. Lines starting with "- " make a list. **bold** works.' },
    { key: 'tech', label: 'Tech stack', type: 'tags', help: 'Comma separated, e.g. Python, OpenCV' },
    { key: 'project_date', label: 'Project date', type: 'date', help: 'Completion date (start date while in progress). The site lists newest first by this date.' },
    { key: 'live_url', label: 'Live URL', type: 'url' },
    { key: 'github_url', label: 'GitHub URL', type: 'url' },
    { key: 'cover_url', label: 'Cover image', type: 'image', ...common('projects'), maxDim: 1600 },
    { key: 'gallery', label: 'Gallery images', type: 'gallery', ...common('projects') },
    { key: 'featured', label: 'Show on landing page (featured)', type: 'toggle' },
    { key: 'published', label: 'Published (visible on the site)', type: 'toggle' },
  ],
  defaults: { published: true, status: 'completed', project_type: 'own', category: 'AI / ML' },
};

export const certificates = {
  recentOrder: true,
  table: 'certificates', title: 'Certificates', noun: 'certificate', subtitle: 'Newest additions come first. Drag to reorder.', hasFeatured: true,
  thumb: (r) => r.image_url, rowTitle: (r) => r.title, rowSub: (r) => [r.issuer, fmtDate(r.issued_on, r.date_precision)].filter(Boolean).join(' · '),
  tags: (r) => [`<span class="chip">${r.category.replace(/</g, '&lt;')}</span>`, ...(r.issued_on ? [] : ['<span class="chip" title="Without a date, the day it was added is used for ordering">No date</span>'])], search: (r) => [r.title, r.issuer, r.category].join(' '), imageKeys: ['image_url'],
  fields: [
    { key: 'title', label: 'Title', type: 'text', required: true, max: 200 },
    { key: 'issuer', label: 'Issuer', type: 'text', required: true, max: 120 },
    { key: 'category', label: 'Category', type: 'text', required: true, max: 60, help: 'e.g. AI & Machine Learning' },
    { key: 'issued_on', label: 'Issued on', type: 'date', precisionKey: 'date_precision' },
    { key: 'credential_url', label: 'Credential URL', type: 'url' },
    { key: 'credential_id', label: 'Credential ID', type: 'text', max: 120 },
    { key: 'description', label: 'Description', type: 'textarea', max: 4000 },
    { key: 'image_url', label: 'Certificate image', type: 'image', ...common('certificates'), maxDim: 1400 },
    { key: 'featured', label: 'Show on landing page (featured)', type: 'toggle' },
    { key: 'published', label: 'Published', type: 'toggle' },
  ],
  defaults: { published: true, date_precision: 'month' },
};

export const badges = {
  recentOrder: true,
  table: 'badges', title: 'Badges', noun: 'badge', subtitle: 'Credly and other digital badges. The landing page shows the first few in your order.',
  thumb: (r) => r.image_url, rowTitle: (r) => r.name, rowSub: (r) => [r.issuer, fmtDate(r.issued_on, r.date_precision)].filter(Boolean).join(' · '),
  tags: (r) => (r.issued_on ? [] : ['<span class="chip" title="Without a date, the day it was added is used for ordering">No date</span>']),
  search: (r) => [r.name, r.issuer, ...(r.skills || [])].join(' '), imageKeys: ['image_url'],
  fields: [
    { key: 'name', label: 'Name', type: 'text', required: true, max: 200 },
    { key: 'issuer', label: 'Issuer', type: 'text', required: true, max: 120 },
    { key: 'issued_on', label: 'Issued on', type: 'date', precisionKey: 'date_precision' },
    { key: 'expires_on', label: 'Expires on', type: 'date', help: 'Leave empty if it never expires.' },
    { key: 'credential_url', label: 'Credential / Credly URL', type: 'url' },
    { key: 'skills', label: 'Skills', type: 'tags' },
    { key: 'description', label: 'Description', type: 'textarea', max: 4000 },
    { key: 'image_url', label: 'Badge image', type: 'image', ...common('badges'), maxDim: 600 },
    { key: 'published', label: 'Published', type: 'toggle' },
  ],
  defaults: { published: true, date_precision: 'day' },
};

export const experience = {
  recentOrder: true,
  table: 'experience', title: 'Experience', noun: 'experience', subtitle: 'Internships and work. Newest additions come first.',
  thumb: (r) => r.image_url, rowTitle: (r) => r.role, rowSub: (r) => [r.company, fmtPeriod(r)].filter(Boolean).join(' · '),
  search: (r) => [r.role, r.company, ...(r.tech || [])].join(' '), imageKeys: ['image_url'],
  fields: [
    { key: 'role', label: 'Role', type: 'text', required: true, max: 200 },
    { key: 'company', label: 'Company', type: 'text', required: true, max: 160 },
    { key: 'kind', label: 'Type', type: 'select', options: [['internship', 'Internship'], ['job', 'Job'], ['freelance', 'Freelance'], ['other', 'Other']] },
    { key: 'location', label: 'Location', type: 'text', max: 120 },
    { key: 'start_date', label: 'Start date', type: 'date' },
    { key: 'end_date', label: 'End date', type: 'date' },
    { key: 'duration_label', label: 'Duration text', type: 'text', max: 60, help: 'Shown when dates are empty, e.g. "6 Weeks".' },
    { key: 'status', label: 'Status', type: 'text', max: 40, help: 'e.g. Completed, Ongoing' },
    { key: 'description', label: 'Description', type: 'textarea', max: 8000 },
    { key: 'tech', label: 'Skills / technologies', type: 'tags' },
    { key: 'image_url', label: 'Logo or certificate image', type: 'image', ...common('experience'), maxDim: 1200 },
    { key: 'is_current', label: 'Currently ongoing', type: 'toggle' },
    { key: 'published', label: 'Published', type: 'toggle' },
  ],
  defaults: { published: true, kind: 'internship', status: 'Completed' },
};

export const skills = {
  table: 'skills', title: 'Skills', noun: 'skill', subtitle: 'Grouped by category on the landing page.',
  rowTitle: (r) => r.name, rowSub: (r) => r.category, search: (r) => `${r.name} ${r.category}`,
  fields: [
    { key: 'name', label: 'Skill', type: 'text', required: true, max: 80 },
    { key: 'category', label: 'Category', type: 'text', required: true, max: 60, help: 'e.g. Languages & AI' },
    { key: 'published', label: 'Published', type: 'toggle' },
  ],
  defaults: { published: true },
};

const mk = (cfg) => (el) => mountCrud(el, cfg);
export const viewProjects = mk(projects), viewCertificates = mk(certificates), viewBadges = mk(badges), viewExperience = mk(experience);
