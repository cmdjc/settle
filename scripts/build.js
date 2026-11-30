// Concatenates src/* back into dist/settle.html (single file, CDN libs).
// Order matters: head -> core -> sims (numeric order) -> shell -> tail.
const fs = require('fs'), path = require('path');
const src = path.join(__dirname, '..', 'src');
const rd = f => fs.readFileSync(path.join(src, f), 'utf8');
const sims = fs.readdirSync(path.join(src, 'sims')).sort().map(f => rd('sims/' + f));
const out = [rd('head.html'), rd('core.js'), ...sims, rd('shell.js'), rd('tail.html')].join('');
const js = out.slice(out.lastIndexOf('<script>') + 8, out.lastIndexOf('</script>'));
fs.mkdirSync(path.join(__dirname, '..', 'dist'), { recursive: true });
fs.writeFileSync(path.join(__dirname, '..', 'dist', 'settle.html'), out);
fs.writeFileSync(path.join(__dirname, '..', 'dist', '.inline.js'), js);
console.log('built dist/settle.html', out.length, 'chars');
