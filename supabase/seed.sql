-- =====================================================================
-- Seed data: everything from the old static data files + old seed.sql, mapped to the new schema.
-- Run once after schema.sql and storage-policies.sql. Safe to re-run: it clears the content tables first.
-- (Images referenced here live in public/assets and are served by the site itself; files you upload
--  later from the admin go to Supabase Storage.)
-- NOT migrated on purpose: the old "documents" table (ID cards, bank statement, marksheets).
-- =====================================================================
begin;
truncate public.skills, public.projects, public.certificates, public.badges, public.experience restart identity;

-- profile
insert into public.profile (id, full_name, tagline, bio, photo_url, resume_url, email, phone, location, socials) values (
  1, 'Sudeen Jain H R', 'AI/ML Engineer & Python Developer',
  'B.Tech Artificial Intelligence and Machine Learning student at Srinivas University, Karnataka, India. I build machine learning projects and full-stack web applications in Python and work with cloud platforms.',
  '/assets/profile/profile.jpg', '/assets/resume/Sudeen-Jain-HR-Resume.pdf',
  'sudeenjainhr@gmail.com', null, 'Karnataka, India',
  '[{"label":"GitHub","url":"https://github.com/sudeenjain"},{"label":"LinkedIn","url":"https://www.linkedin.com/in/sudeenjain"},{"label":"Instagram","url":"https://instagram.com/sudeenjain"}]'::jsonb)
on conflict (id) do update set full_name = excluded.full_name, tagline = excluded.tagline, bio = excluded.bio,
  photo_url = excluded.photo_url, resume_url = excluded.resume_url, email = excluded.email, location = excluded.location, socials = excluded.socials;

-- site_settings
insert into public.site_settings (key, value, label, section, kind, help, sort_order) values
  ('hero_greeting', 'Hello, I am', 'Greeting line', 'Hero', 'text', '', 10),
  ('hero_name', 'Sudeen Jain H R', 'Name (main headline)', 'Hero', 'text', '', 20),
  ('hero_subtitle', 'B.Tech in AI & ML — Srinivas University', 'Subtitle', 'Hero', 'text', '', 30),
  ('hero_roles', 'AI & Machine Learning Engineer
Python Developer
Cloud Computing Enthusiast
Data Science Explorer
Full-Stack Web Developer
Problem Solver & Innovator', 'Rotating roles', 'Hero', 'textarea', 'One per line. They rotate under the name.', 40),
  ('hero_cta_primary', 'Explore my work', 'Primary button label', 'Hero', 'text', '', 50),
  ('hero_cta_secondary', 'Let''s connect', 'Secondary button label', 'Hero', 'text', '', 60),
  ('about_title', 'Engineering Intelligence', 'About heading', 'About', 'text', '', 70),
  ('about_text', 'I''m a driven AI & Machine Learning engineer currently pursuing my B.Tech at Srinivas University. My passion lies at the intersection of data science and software engineering — building intelligent systems that turn raw data into actionable insights and real-world solutions.

From training deep learning models to deploying cloud-native applications, I thrive on tackling complex challenges. My toolkit spans Python, TensorFlow, AWS, Azure, and modern web technologies — and I''m always learning something new.', 'About text', 'About', 'textarea', 'Separate paragraphs with a blank line.', 80),
  ('skills_title', 'Skills', 'Skills title', 'Section titles', 'text', '', 90),
  ('skills_subtitle', 'Tools and technologies I work with.', 'Skills subtitle', 'Section titles', 'text', '', 100),
  ('projects_title', 'Projects', 'Projects title', 'Section titles', 'text', '', 110),
  ('projects_subtitle', 'A selection of AI/ML apps, web tools and client websites I have built.', 'Projects subtitle', 'Section titles', 'text', '', 120),
  ('experience_title', 'Experience & internships', 'Experience title', 'Section titles', 'text', '', 130),
  ('experience_subtitle', 'Hands-on work and training with industry partners.', 'Experience subtitle', 'Section titles', 'text', '', 140),
  ('certificates_title', 'Certificates', 'Certificates title', 'Section titles', 'text', '', 150),
  ('certificates_subtitle', 'Courses and programmes I have completed.', 'Certificates subtitle', 'Section titles', 'text', '', 160),
  ('badges_title', 'Badges', 'Badges title', 'Section titles', 'text', '', 170),
  ('badges_subtitle', 'Verified digital credentials.', 'Badges subtitle', 'Section titles', 'text', '', 180),
  ('contact_title', 'Get in touch', 'Contact title', 'Section titles', 'text', '', 190),
  ('view_all_label', 'View all', '"View all" label', 'Section titles', 'text', '', 200),
  ('contact_text', 'Have a project idea, a collaboration opportunity, or just want to say hello? Drop me a message — I''d love to hear from you!', 'Contact intro', 'Contact & footer', 'textarea', '', 210),
  ('contact_button', 'Send message', 'Contact form button', 'Contact & footer', 'text', '', 220),
  ('resume_label', 'Download resume', 'Resume button label', 'Contact & footer', 'text', '', 230),
  ('footer_text', '© {year} Sudeen Jain H R. All rights reserved.', 'Footer text', 'Contact & footer', 'text', '{year} becomes the current year.', 240),
  ('seo_title', 'Sudeen Jain H R | AI/ML Engineer & Python Developer', 'Home page title', 'SEO', 'text', 'Aim for 30–60 characters.', 250),
  ('seo_description', 'Portfolio of Sudeen Jain H R, an AI/ML engineering student: machine learning and Python projects, cloud computing, internships, certificates and badges.', 'Home page description', 'SEO', 'textarea', 'Aim for 70–160 characters.', 260),
  ('landing_projects_count', '8', 'Projects in the landing-page carousel', 'Landing page', 'number', '3 to 12. A looping carousel of your most recent projects.', 270),
  ('intro_enabled', 'true', 'Logo intro animation', 'Landing page', 'toggle', 'On (default): the logo draws itself and flies into the header, once per visit. Off: no intro.', 272),
  ('landing_featured_first', 'false', 'Featured items first on the landing page', 'Landing page', 'toggle', 'Off (default): the landing page shows the most recent items. On: items marked Featured come first.', 275),
  ('landing_certificates_count', '6', 'Certificates on the landing page', 'Landing page', 'number', '3 to 6.', 280),
  ('landing_badges_count', '8', 'Badges in the landing-page carousel', 'Landing page', 'number', '3 to 12. A looping carousel of your most recent badges.', 290),
  ('landing_experience_count', '3', 'Experience items on the landing page', 'Landing page', 'number', '1 to 6.', 300),
  ('logo_url', '/assets/brand/logo.svg', 'Logo (navbar and admin login)', 'Branding', 'image', 'Square image, at least 128 px. Leave the default for the SJ monogram.', 310),
  ('favicon_url', '/assets/brand/favicon-32.png', 'Favicon', 'Branding', 'image', 'PNG, at least 64 px, square.', 320),
  ('og_image_url', '/assets/brand/og-image.png', 'Social share image', 'Branding', 'image', '1200 × 630 px.', 330),
  ('analytics_enabled', 'true', 'Collect visitor analytics', 'Analytics', 'toggle', 'Anonymous page views for the dashboard. No cookies, no IP addresses stored.', 340)
on conflict (key) do update set value = excluded.value, label = excluded.label, section = excluded.section, kind = excluded.kind, help = excluded.help, sort_order = excluded.sort_order;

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

-- skills
insert into public.skills (name, category, sort_order) values
  ('Python', 'Languages & AI', 10),
  ('Machine Learning', 'Artificial Intelligence', 20),
  ('Artificial Intelligence', 'Artificial Intelligence', 30),
  ('Data Science', 'Data Engineering', 40),
  ('SQL & RDBMS', 'Databases', 50),
  ('AWS Cloud', 'Cloud Computing', 60),
  ('Azure', 'Cloud Computing', 70),
  ('HTML/CSS', 'Frontend Development', 80),
  ('JavaScript', 'Frontend Development', 90),
  ('Java', 'Languages & AI', 100),
  ('Data Visualization', 'Data Engineering', 110),
  ('Algorithm Design', 'Fundamentals', 120),
  ('Deep Learning', 'Artificial Intelligence', 130),
  ('Git & GitHub', 'Developer Tools', 140);

-- projects (newest-first rule applies to rows you add later; seed uses explicit order)
insert into public.projects (slug, title, summary, description, tech, category, cover_url, live_url, github_url, status, featured, published, sort_order) values
  ('gesture-flow', 'Gesture Flow', 'Control a presentation with your bare hands: the webcam tracks your gestures — open palm for the next slide, closed fist for the previous — so there is no clicker to lose.', 'Processes raw camera footage inputs and maps points vectors using MediaPipe.

**Problem**
Presenters are tied to a keyboard or a clicker, which breaks eye contact and flow.

**Role**
Solo build: idea, gesture logic and web interface.

**Approach**
The webcam stream is analysed in the browser; an open palm triggers the next slide and a closed fist the previous one.', array['Python', 'Computer Vision', 'OpenCV', 'Gesture Control', 'Web App']::text[], 'AI / ML', '/assets/projects/gesture-flow.webp', 'https://guestureflow.vercel.app/', 'https://github.com/sudeenjain/guesture_flow', 'completed', true, true, 10),
  ('folioai', 'FolioAI', 'Turns a GitHub ID, LinkedIn data and a resume (or a short bio) into a professional portfolio website in seconds — no coding required.', 'Allows users to customize section layouts and prompts LLMs to structure summary fields.

**Problem**
Building a good portfolio site takes design and coding skills many students do not have.

**Role**
Solo build: product idea, AI prompt flow and front end.

**Approach**
The user supplies a GitHub ID, LinkedIn data and a resume or short bio; the app turns it into a finished portfolio website.', array['AI', 'JavaScript', 'Automation', 'Portfolio Generator', 'Web App']::text[], 'AI / ML', '/assets/projects/folio-ai.webp', 'https://portfolio-ai-eta-dusky.vercel.app/', 'https://github.com/sudeenjain/folioAI', 'completed', true, true, 20),
  ('careerready', 'CareerReady', 'An AI career workspace: skill verification, gap analysis, roadmaps and interview drills in one dashboard, with a personal assistant that plans your week.', 'Allows users to take mock aptitude tests and build custom resumes in real-time.

**Problem**
Students juggle skill checks, roadmaps and interview prep across many separate tools.

**Role**
Solo build: dashboard design and AI features.

**Approach**
One workspace for skill verification, gap analysis, learning roadmaps and interview drills, with an assistant that plans the week.', array['JavaScript', 'Web App', 'Career Tools', 'AI', 'Dashboard']::text[], 'AI / ML', '/assets/projects/career-ready.webp', 'https://dist-steel-beta-55.vercel.app/#/landing', 'https://github.com/sudeenjain/CarrerReady', 'completed', true, true, 30),
  ('attendance-tracker', 'Attendance Tracker', 'Attendance marking with a live biometric face scanner — align your face and blink to pass the liveness check before attendance is recorded.', 'Builds modular student visual charts, updates daily database fields, and provides tabular summaries.

**Problem**
Manual attendance is slow and easy to fake with a photo or a proxy.

**Role**
Solo build: face scanning flow and liveness check.

**Approach**
A live face scanner asks the user to align their face and blink; attendance is recorded only after the liveness check passes.', array['JavaScript', 'Web App', 'Data Tracking', 'Face Recognition', 'Liveness Check']::text[], 'AI / ML', '/assets/projects/attendance-tracker.webp', 'https://attendance-tracker-eight-blush.vercel.app/', 'https://github.com/sudeenjain/attendence_tracker', 'completed', true, true, 40),
  ('cineai-movie-recommendation', 'CineAI — Movie Recommendation', 'An AI-powered movie recommendation app behind a cinematic intro screen.', 'Performs TF-IDF and bag-of-words vectorization on movies cast, directors, and genres columns.', array['Python', 'Machine Learning', 'Recommendation Engine', 'AI', 'Web App']::text[], 'AI / ML', '/assets/projects/cine-ai.webp', 'https://movie-recommendation-plum-phi.vercel.app/', 'https://github.com/sudeenjain/Movie_Recommendation', 'completed', true, true, 50),
  ('neuralcart-product-recommendation', 'NeuralCart — Product Recommendation', 'An AI recommendation engine that suggests products to shoppers, presented as a neural-powered storefront.', 'Performs user-based collaborative routing and groups products categories tags.', array['Python', 'AI', 'Recommendation Engine', 'Web App']::text[], 'AI / ML', '/assets/projects/neural-cart.webp', 'https://ai-recommendation-system-gamma.vercel.app/', 'https://github.com/sudeenjain/Product_Recommendation', 'completed', true, true, 60),
  ('smart-to-do-list-taskflow', 'Smart To-Do List (TaskFlow)', 'An intelligent task manager with search, status filters (all / active / done), a high-priority filter and sorting.', 'Uses JSON configuration file persistence, custom status updates, and priorities levels routing.', array['Python', 'File I/O', 'CLI', 'Task Management', 'Productivity', 'Web App']::text[], 'Web App', '/assets/projects/taskflow.webp', 'https://to-do-list-in-python.vercel.app/', 'https://github.com/sudeenjain/to-do-list-in-python', 'completed', false, true, 70),
  ('currency-converter', 'Currency Converter', 'A real-time currency converter supporting 150+ currencies with instant conversion rates and a clean interface.', 'Retrieves live exchange data from OpenExchangeRates API and stores currency mappings in custom visual lists.', array['JavaScript', 'REST API', 'Exchange Rates', 'Responsive', 'Live APIs', 'Web App']::text[], 'Web App', '/assets/projects/currency-converter.webp', 'https://currency-converter-phi-one.vercel.app/', 'https://github.com/sudeenjain/currency-converter', 'completed', false, true, 80),
  ('abhimo-technologies', 'Abhimo Technologies', 'Corporate website for a software product company serving the banking, oil & gas and cashew industries. Presents their custom software, IT consulting and outsourcing services, products, clients, internship programme, gallery and news, with an Abhi Bot chat assistant for visitors.', '', array['Company Website', 'Chatbot']::text[], 'Client Work', '/assets/projects/client-abhimo.webp', 'https://abhimo.com/', null, 'completed', false, true, 90),
  ('realindua', 'Realindua', 'A video-sharing platform landing experience: discover, watch and share videos, with a video search bar, language switcher, login and sign-up, and floating poster cards over a cinematic dark hero.', '', array['Video Platform', 'Web App']::text[], 'Client Work', '/assets/projects/client-realindua.webp', 'https://www.realindua.com/', null, 'completed', false, true, 100),
  ('perks-properties', 'Perks Properties', 'Real-estate website where visitors search properties or locations and browse buy, sell and rent listings, subscriptions, reviews and consultant pages, with a built-in assistant and user login.', '', array['Real Estate', 'Property Search']::text[], 'Client Work', '/assets/projects/client-perks-property.webp', 'https://dev.perksproperty.com/', null, 'completed', false, true, 110),
  ('all-in-one-technology-caltronics', 'All In One Technology (Caltronics)', 'Website for a laboratory engineering and statutory compliance enterprise (est. 2004, Morbi): Caltronics lab instruments, BIS / ISI certification consulting, calibration and government turn-key testing projects, with divisions, services, instruments and project pages.', '', array['Business Website', 'Industrial']::text[], 'Client Work', '/assets/projects/client-all-in-one.webp', 'http://allinonetech.co.in/', null, 'completed', false, true, 120),
  ('mahalaxmi-industrial-association', 'Mahalaxmi Industrial Association', 'Association website with the tagline Empowering Industries, Promoting Innovation, Building Strong Business Networks, covering the association''s about page, office bearers, activities and training programs.', '', array['Association Website']::text[], 'Client Work', '/assets/projects/client-mahalaxmi.webp', 'https://mahalaxmiindustrialassociation.org/about', null, 'completed', false, true, 130),
  ('chinmaya-school-mangalore', 'Chinmaya School, Mangalore', 'School website that presents the campus, faculty, management, gallery, transport and activities, with Explore Programs and Contact calls to action and a WhatsApp chat button for parents.', '', array['School Website']::text[], 'Client Work', '/assets/projects/client-chinmaya.webp', 'https://chinmayaschoolmangalore.in/', null, 'completed', false, true, 140),
  ('kushal-industries-association', 'Kushal Industries Association', 'Website for a textile trade association supporting the technical textile sector and garment exports in Karnataka since 1988, with membership, office bearers, contact details and a Join Association call to action.', '', array['Association Website', 'Textile']::text[], 'Client Work', '/assets/projects/client-kushal.webp', 'https://kushalindustriesassociation.org/', null, 'completed', false, true, 150),
  ('game-level-difficulty-balancer', 'Game Level Difficulty Balancer', 'An algorithmic solution that dynamically optimizes game difficulty curves using DAA principles — ensuring engaging, balanced gameplay.', 'Full implementation of priority queues, dynamic difficulty adjustment curves, and time complexity profiles to control gamer pacing in 2D platformers.', array['Python', 'Algorithms', 'DAA', 'Dynamic Programming']::text[], 'Algorithms', '/assets/projects/game-level-difficulty-balancer.webp', null, 'https://github.com/sudeenjain/DAA-miniproject', 'completed', false, true, 160),
  ('book-recommender-system', 'Book Recommender System', 'An intelligent book recommendation engine built with Advanced Java that suggests titles based on user reading preferences and behavior patterns.', 'Includes content-based recommendations, user history vector models, and robust database support using JDBC.', array['Java', 'Advanced Java', 'Recommendation Engine']::text[], 'AI / ML', '/assets/projects/book-recommender-system.webp', null, 'https://github.com/sudeenjain/Adavanced-Java-BookRecommender', 'completed', false, true, 170),
  ('ibm-ml-recommender', 'IBM ML Recommender', 'A Python-based collaborative filtering system that leverages machine learning to predict user preferences and generate personalized recommendations.', 'Calculates cosine similarity and matrix factorization over high-density user reviews matrices.', array['Python', 'Machine Learning', 'Collaborative Filtering', 'IBM']::text[], 'AI / ML', '/assets/projects/ibm-ml-recommender.webp', null, 'https://github.com/sudeenjain/IBM-miniproject', 'completed', false, true, 180),
  ('interactive-recipe-finder', 'Interactive Recipe Finder', 'A dynamic web application enabling users to search, filter, and discover recipes with real-time ingredient matching and beautiful UI.', 'Uses external recipe search APIs, local storage caching, and sleek grid layout structure.', array['HTML', 'CSS', 'JavaScript', 'API Integration']::text[], 'Web App', '/assets/projects/interactive-recipe-finder.webp', null, 'https://github.com/sudeenjain/-interactive-recipe-finder', 'completed', false, true, 190),
  ('portfolio-website', 'Portfolio Website', 'An earlier version of this personal portfolio site, showcasing projects, certifications, and skills.', 'Static website built using responsive CSS grids, CSS custom variables, and basic interactive JS.', array['HTML', 'CSS', 'JavaScript']::text[], 'Web App', '/assets/projects/portfolio-website.webp', 'https://sudeenjain.github.io/portfolio/', 'https://github.com/sudeenjain/portfolio', 'completed', false, true, 200),
  ('amazon-bestseller-recommender', 'Amazon Bestseller Recommender', 'A machine learning model that analyzes Amazon bestseller data to recommend similar high-performing products.', 'Performs exploratory data analysis on 10,000+ items and classifies them using random forests.', array['Python', 'Machine Learning', 'Data Analysis']::text[], 'AI / ML', '/assets/projects/amazon-bestseller-recommender.webp', 'https://ibm-mini-project.vercel.app/', 'https://github.com/sudeenjain/Amazon-Bestseller-Recommender', 'completed', false, true, 220),
  ('ai-dictionary', 'AI Dictionary', 'An AI-powered dictionary tool offering smart word definitions, usage examples, and contextual understanding.', 'Interfaces with web APIs, processes NLP parameters, and parses dictionary definitions.', array['AI', 'NLP', 'JavaScript']::text[], 'AI / ML', '/assets/projects/ai-dictionary.webp', null, 'https://github.com/sudeenjain/AI_dictonary', 'completed', false, true, 230);

-- client work (shown with a "Client project" badge)
update public.projects set project_type = 'client' where slug in ('abhimo-technologies', 'realindua', 'perks-properties', 'all-in-one-technology-caltronics', 'mahalaxmi-industrial-association', 'chinmaya-school-mangalore', 'kushal-industries-association');

-- certificates
insert into public.certificates (title, issuer, category, image_url, credential_url, description, featured, published, sort_order) values
  ('Getting Started with Artificial Intelligence', 'IBM SkillsBuild', 'AI & Machine Learning', '/assets/certificates/ai-ml/getting-started-ai-ibm-skillsbuild.jpg', 'https://www.credly.com/badges/de0e7fd4-8593-48c7-95f6-104af1769c4e/linked_in?t=t3kl17', 'Comprehensive introduction to Artificial Intelligence concepts, ethical AI, and practical applications across industries.', true, true, 10),
  ('Deep Learning using TensorFlow', 'IBM', 'AI & Machine Learning', '/assets/certificates/ai-ml/deep-learning-tensorflow-ibm.jpg', null, 'Deep learning concepts including CNNs, RNNs, and autoencoders using TensorFlow.', false, true, 20),
  ('IBM Watson Services – Rapid Development', 'IBM', 'AI & Machine Learning', '/assets/certificates/ai-ml/ibm-watson-services-rapid-dev.jpg', null, 'Job training in building chat widgets and AI services rapidly with IBM Watson.', false, true, 30),
  ('Introduction to Artificial Intelligence', 'Simplilearn SkillUp', 'AI & Machine Learning', '/assets/certificates/ai-ml/intro-to-ai-simplilearn.jpg', null, 'Overview of AI techniques, applications, and basic algorithms.', false, true, 40),
  ('Introduction to Generative AI Studio', 'Google Cloud + Simplilearn', 'AI & Machine Learning', '/assets/certificates/ai-ml/intro-generative-ai-studio-google-cloud.jpg', null, 'Practical generative AI studio skills using Google Cloud tools.', false, true, 50),
  ('Machine Learning', 'Ethnotech Academy', 'AI & Machine Learning', '/assets/certificates/ai-ml/machine-learning-ethnotech.jpg', null, 'Practical ML training with regression, classification, and clustering implementation.', false, true, 60),
  ('Machine Learning', 'Intel EdGate Technologies', 'AI & Machine Learning', '/assets/certificates/ai-ml/machine-learning-intel-edgate.jpg', null, 'Industrial training utilizing Intel solutions and tools for ML.', false, true, 70),
  ('Predictive Analytics using IBM SPSS Modeler', 'IBM', 'AI & Machine Learning', '/assets/certificates/ai-ml/predictive-analytics-ibm-spss.jpg', null, 'Data mining and predictive analytics modeling using IBM SPSS.', false, true, 80),
  ('AWS Academy Cloud Foundations', 'AWS Academy', 'Cloud Computing', '/assets/certificates/cloud-computing/aws-academy-cloud-foundations.jpg', 'https://www.credly.com/badges/850a46b9-cd01-46eb-a853-35550567b86c/linked_in?t=t3kloq', 'Graduate training badge in AWS cloud fundamentals and architecture — covering core services, pricing, and security.', true, true, 90),
  ('Solution Architecture', 'AWS + Forage', 'Cloud Computing', '/assets/certificates/cloud-computing/aws-solutions-architecture-forage.jpg', 'https://media.licdn.com/dms/image/v2/D4E22AQEGpdCmKHz7zA/feedshare-shrink_800/B4EZddSqCDHYAg-/0/1749616862439?e=1766620800&v=beta&t=_TCJKrqS71aJvjW24OvR1IKrAknmvRVPPPjzfHIsnjY', 'Job simulation in designing scalable, resilient solution architectures for enterprise-grade systems.', true, true, 100),
  ('Journey to Cloud', 'IBM SkillsBuild', 'Cloud Computing', '/assets/certificates/cloud-computing/journey-to-cloud-ibm.jpg', 'https://www.credly.com/badges/85e4145d-ecb3-4b8f-bb30-e4e47b4a26cc/linked_in?t=t3kkzf', 'Envisioning cloud-first solutions, digital transformation strategies, and enterprise architecture design.', true, true, 110),
  ('Azure Fundamentals', 'Skillsoft', 'Cloud Computing', '/assets/certificates/cloud-computing/azure-fundamentals-skillsoft.jpg', 'https://skillsoft.digitalbadges.skillsoft.com/481daa56-525f-46d3-b249-ff884ef8ee85', 'Microsoft Azure cloud computing essentials — virtual machines, storage, networking, and identity management.', true, true, 120),
  ('Microsoft Azure Fundamentals', 'Infosys Springboard', 'Cloud Computing', '/assets/certificates/cloud-computing/azure-fundamentals-infosys.jpg', null, 'Microsoft Azure cloud computing foundations and services overview.', false, true, 130),
  ('Web Development Fundamentals', 'IBM SkillsBuild', 'Web Development & Software', '/assets/certificates/web-development/web-dev-fundamentals-ibm.jpg', 'https://www.credly.com/badges/2977f3c8-acb9-4ad3-a4fb-37ce1220d25d/linked_in_profile', 'Full-stack web development covering front-end technologies, responsive design, and modern deployment pipelines.', true, true, 140),
  ('Front-End Web Development Internship', 'IBM SkillsBuild & Edunet Foundation', 'Web Development & Software', '/assets/certificates/web-development/frontend-webdev-internship-ibm-edunet.jpg', null, 'Front-End Web Development Internship certification.', false, true, 150),
  ('Website Development Tutorial', 'Infosys Springboard', 'Web Development & Software', '/assets/certificates/web-development/website-dev-tutorial-infosys.jpg', null, 'Practical training in website layout and styling.', false, true, 160);

-- badges
insert into public.badges (name, issuer, image_url, credential_url, issued_on, date_precision, expires_on, description, skills, sort_order) values
  ('Prepare Data for ML APIs', 'Google Cloud', '/assets/badges/prepare-data-ml-apis.png', 'https://www.credly.com/badges/d6534857-e7f5-49d5-be4c-d40a91e5cb48', '2026-04-14', 'day', null, 'Hands-on labs on preparing data for ML APIs using Dataflow, DataProc, and AI APIs.', array['Python', 'TensorFlow', 'Dataflow', 'DataProc', 'Vertex AI', 'ML']::text[], 10),
  ('Deep Learning using TensorFlow', 'IBM', '/assets/badges/deep-learning-tensorflow.png', 'https://www.credly.com/badges/a289455e-4038-4810-a13d-f07613725b8b', '2026-03-30', 'day', null, 'Deep learning concepts including CNNs, RNNs, and autoencoders using TensorFlow.', array['Deep Learning', 'TensorFlow', 'CNN', 'RNN', 'Autoencoders']::text[], 20),
  ('IT Specialist – Artificial Intelligence', 'Certiport (Pearson VUE)', '/assets/badges/it-specialist-ai.png', 'https://www.credly.com/badges/851d7a73-3caf-4851-baeb-52645964d1be', '2025-12-16', 'day', '2030-12-01', 'Validated expertise in AI fundamentals, ML concepts, and cloud-based AI solutions.', array['AI', 'Machine Learning', 'AWS', 'Azure']::text[], 30),
  ('AWS Academy – Cloud Foundations', 'Amazon Web Services', '/assets/badges/aws-cloud-foundations.png', 'https://www.credly.com/badges/850a46b9-cd01-46eb-a853-35550567b86c', '2025-01-10', 'day', null, 'AWS Cloud Foundations training covering core services, architecture, pricing & support.', array['AWS Cloud', 'AWS Architecture', 'Core Services', 'Pricing']::text[], 40),
  ('Web Development Fundamentals', 'IBM SkillsBuild', '/assets/badges/web-dev-fundamentals.png', 'https://www.credly.com/badges/2977f3c8-acb9-4ad3-a4fb-37ce1220d25d', '2025-10-03', 'day', null, 'Web development principles including front-end, back-end, responsive design & deployment.', array['HTML', 'CSS', 'JavaScript', 'DevOps', 'Responsive']::text[], 50),
  ('Journey to Cloud: Envisioning Your Solution', 'IBM SkillsBuild', '/assets/badges/journey-to-cloud.png', 'https://www.credly.com/badges/85e4145d-ecb3-4b8f-bb30-e4e47b4a26cc', '2025-07-16', 'day', null, 'Cloud computing concepts, digital transformation strategies & enterprise design thinking.', array['Cloud', 'Microservices', 'SaaS', 'PaaS', 'IaaS', 'API']::text[], 60),
  ('Getting Started with AI', 'IBM SkillsBuild', '/assets/badges/getting-started-ai.png', 'https://www.credly.com/badges/de0e7fd4-8593-48c7-95f6-104af1769c4e', '2025-01-01', 'year', null, 'Comprehensive introduction to Artificial Intelligence concepts, ethical AI, and practical applications across industries.', array['AI Fundamentals', 'Ethical AI', 'Applications']::text[], 70);

-- experience
insert into public.experience (role, company, kind, start_date, end_date, duration_label, description, tech, image_url, status, sort_order) values
  ('AI & Machine Learning Internship', 'Averixis Solutions', 'internship', '2025-08-01', '2025-12-01', '', 'Built strong foundations in AI & ML concepts, applied learning through practical tasks, and developed problem-solving skills aligned with industry expectations. Recognized under AICTE.', array['AI', 'Machine Learning', 'AICTE', 'Problem Solving', 'Data Analysis']::text[], '/assets/experience/aiml-averixis.jpg', 'Completed', 10),
  ('Front-End Web Development Internship', 'Edunet Foundation & IBM SkillsBuild', 'internship', null, null, '6 Weeks', 'Gained hands-on experience building responsive and interactive web pages, working with HTML, CSS, JavaScript, and modern frameworks. Strengthened UI/UX design principles and deployment skills. In collaboration with AICTE.', array['HTML', 'CSS', 'JavaScript', 'UI/UX', 'Responsive Design', 'IBM SkillsBuild']::text[], '/assets/experience/frontend-edunet.jpg', 'Completed', 20),
  ('Emerging Technologies — AI & Cloud', 'Edunet Foundation & IBM', 'internship', null, null, '4 Weeks', 'Strengthened skills in AI and Cloud platforms while gaining hands-on exposure to real-world applications. In collaboration with AICTE and IBM.', array['AI', 'Cloud Computing', 'IBM', 'AICTE', 'Emerging Tech']::text[], '/assets/experience/ai-cloud-edunet.jpg', 'Completed', 30),
  ('UI/UX Design Internship', 'Snestron Systems Pvt. Ltd.', 'internship', '2025-07-01', '2025-08-01', '', 'Enhanced understanding of user-centered design and creative problem solving. Completed a 4-week online internship contributing meaningfully to design projects.', array['UI/UX', 'User Research', 'Prototyping', 'Design Thinking', 'Figma']::text[], '/assets/experience/uiux-snestron.jpg', 'Completed', 40),
  ('Web Development Internship', 'Abhimo Technologies', 'internship', null, null, '2026', 'Contributed to full-stack web development projects, building and debugging PHP backends and JavaScript frontends across multiple client products.', array['PHP', 'JavaScript', 'MySQL', 'Full-Stack', 'Debugging']::text[], '/assets/experience/abhimo.jpg', 'Completed', 50);

commit;
