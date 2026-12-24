#!/usr/bin/env node
// Re-creates the two vendored browser libraries used by the admin (committed in public/admin/vendor/).
// Only needed when you want to upgrade them:  npm install && npm run vendor
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const out = path.resolve(__dirname, '../public/admin/vendor');
fs.mkdirSync(out, { recursive: true });
esbuild.buildSync({
  stdin: { contents: 'export { createClient } from "@supabase/supabase-js";', resolveDir: path.resolve(__dirname, '..') },
  bundle: true, minify: true, format: 'esm', target: 'es2020', outfile: path.join(out, 'supabase.js'),
});
fs.copyFileSync(require.resolve('chart.js/dist/chart.umd.js'), path.join(out, 'chart.umd.js'));
fs.copyFileSync(path.resolve(__dirname, '../node_modules/jspdf/dist/jspdf.umd.min.js'), path.resolve(__dirname, '../public/js/vendor/jspdf.umd.min.js'));
console.log('vendor: wrote public/admin/vendor/supabase.js and chart.umd.js');
