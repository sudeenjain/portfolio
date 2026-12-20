-- Run once in the Supabase SQL editor on an EXISTING project to add the landing-page effect switches.
-- Safe to re-run: it never overwrites a value you have already set in the admin.

-- Landing-page motion switches (each effect can be turned off from Admin > Site content > Landing page).
-- Separate upsert on purpose: it never overwrites `value`, so re-running this seed does not switch an effect back on.
insert into public.site_settings (key, value, label, section, kind, help, sort_order) values
  ('fx_hero_reveal', 'true', 'Hero photo: blob reveal on load', 'Landing page', 'toggle', 'The portrait is revealed by organic blobs when the page opens. Off: the photo is simply shown.', 301),
  ('fx_hero_ring', 'true', 'Hero photo: gradient ring and float', 'Landing page', 'toggle', 'A rotating gradient ring around the portrait, which also floats gently.', 302),
  ('fx_hero_glare', 'true', 'Hero photo: mouse-follow glare', 'Landing page', 'toggle', 'A soft highlight that follows the pointer over the portrait (desktop with a mouse only).', 303),
  ('fx_scroll_progress', 'true', 'Scroll progress bar', 'Landing page', 'toggle', 'A thin gradient bar at the very top that fills as you scroll.', 304),
  ('fx_heading_words', 'true', 'Word-by-word heading reveals', 'Landing page', 'toggle', 'Section headings appear one word at a time as they scroll into view.', 305),
  ('fx_project_stack', 'true', 'Projects: sticky stacked cards (desktop)', 'Landing page', 'toggle', 'On desktop the projects stack on top of each other as you scroll. Phones and tablets keep the looping carousel.', 306),
  ('fx_magnetic_buttons', 'true', 'Magnetic primary buttons (desktop)', 'Landing page', 'toggle', 'Primary buttons lean toward the pointer (desktop with a mouse only).', 307)
on conflict (key) do update set label = excluded.label, section = excluded.section, kind = excluded.kind, help = excluded.help, sort_order = excluded.sort_order;
