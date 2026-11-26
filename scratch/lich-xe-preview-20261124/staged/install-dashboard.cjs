const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = '/tmp/delivery-schedule-new';
const items = JSON.parse(fs.readFileSync(path.join(root, 'install-manifest.json'), 'utf8')).dashboard;
const hash = file => fs.existsSync(file) ? crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') : null;
for (const item of items) {
  if (hash(item.target) !== item.before) throw new Error(`Concurrent change detected: ${item.target}`);
  if (hash(path.join(root, item.source)) !== item.after) throw new Error(`Invalid staged file: ${item.source}`);
}
for (const item of items) {
  fs.mkdirSync(path.dirname(item.target), { recursive: true });
  const temp = `${item.target}.delivery-update.tmp`;
  fs.copyFileSync(path.join(root, item.source), temp);
  if (fs.existsSync(item.target)) fs.chmodSync(temp, fs.statSync(item.target).mode);
  fs.renameSync(temp, item.target);
}
console.log(`Installed ${items.length} verified Dashboard files atomically.`);
