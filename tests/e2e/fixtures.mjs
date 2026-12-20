// Mock of the Supabase REST API used by the public site, so the tests are offline and deterministic.
export const FX_KEYS = ['fx_hero_reveal', 'fx_hero_ring', 'fx_hero_glare', 'fx_scroll_progress', 'fx_heading_words', 'fx_project_stack', 'fx_magnetic_buttons'];

const project = (i) => ({ id: `p${i}`, slug: `project-${i}`, title: `Project number ${i}`, summary: 'A short summary of what this project does and why it matters. '.repeat(2), category: 'AI/ML',
  tech: ['Python', 'Supabase'], cover_url: '/assets/profile/profile.jpg', live_url: null, github_url: null, status: 'completed', featured: i < 4, published: true, sort_order: i, project_date: `2026-0${(i % 9) + 1}-01`, created_at: `2026-0${(i % 9) + 1}-01T00:00:00Z` });

export function tables(overrides = {}) {
  const settings = { intro_enabled: 'false', landing_projects_count: '6', hero_name: 'Sudeen Jain H R', about_title: 'Engineering Intelligence', skills_title: 'Skills', projects_title: 'Projects', ...Object.fromEntries(FX_KEYS.map((k) => [k, 'true'])), ...overrides };
  return {
    profile: [{ id: 1, full_name: 'Sudeen Jain H R', tagline: 'AI/ML Engineer', bio: 'Bio', photo_url: '/assets/profile/profile.jpg', resume_url: '/assets/resume/Sudeen-Jain-HR-Resume.pdf', email: 'a@b.co', phone: null, location: 'Karnataka, India', socials: [] }],
    site_settings: Object.entries(settings).map(([key, value]) => ({ key, value })),
    skills: ['Python', 'Machine Learning', 'SQL', 'AWS', 'Docker', 'Git'].map((name, i) => ({ name, category: i < 3 ? 'Core' : 'Tools' })),
    projects: Array.from({ length: 6 }, (_, i) => project(i + 1)),
    certificates: Array.from({ length: 3 }, (_, i) => ({ id: `c${i}`, title: `Certificate ${i}`, issuer: 'Org', category: 'AI', image_url: null, credential_url: null, issued_on: '2026-01-01', date_precision: 'month', published: true, sort_order: i })),
    badges: Array.from({ length: 4 }, (_, i) => ({ id: `b${i}`, title: `Badge ${i}`, issuer: 'Org', image_url: null, credential_url: null, issued_on: '2026-01-01', published: true, sort_order: i })),
    experience: [{ id: 'e1', role: 'Intern', company: 'Acme', duration_label: '2026', is_current: true, summary: 'Worked on things.', tech: [], published: true, sort_order: 0 }],
  };
}

/** Routes every Supabase request of the page to the fixtures (reads) or a 201 (analytics inserts). */
export async function mockSupabase(page, overrides) {
  const data = tables(overrides);
  await page.route('https://*.supabase.co/**', (route) => {
    const req = route.request();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (req.method() !== 'GET') return route.fulfill({ status: 201, headers: cors, body: '' });
    const table = new URL(req.url()).pathname.split('/').pop();
    return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(data[table] ?? []) });
  });
}
