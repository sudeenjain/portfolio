-- Run once in Supabase -> SQL Editor. Your live site reads this value from the database, so it overrides the HTML file.
update site_settings
set value = 'Portfolio of Sudeen Jain H R, an AI/ML engineering student: machine learning and Python projects, cloud computing, internships, certificates and badges.'
where key = 'seo_description';
