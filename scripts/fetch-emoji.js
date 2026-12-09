/* Скачивает русские названия эмодзи (emojibase-data) и пишет www/js/emoji-ru.js.
   Работает при сборке в GitHub Actions. Если пакет недоступен — остаётся пустая база. */
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const OUT = path.join(__dirname, '..', 'app', 'src', 'main', 'assets', 'www', 'js', 'emoji-ru.js');
const TMP = path.join(__dirname, '..', '.emojitmp');
fs.rmSync(TMP, { recursive: true, force: true });
fs.mkdirSync(TMP, { recursive: true });
fs.writeFileSync(path.join(TMP, 'package.json'), '{"name":"e","version":"1.0.0"}');

let list = [];
try {
  cp.execSync('npm install --no-audit --no-fund --silent emojibase-data', { cwd: TMP, stdio: 'pipe', timeout: 180000 });
  const dir = path.join(TMP, 'node_modules', 'emojibase-data', 'ru');
  let data = null;
  for (const f of ['compact.json', 'data.json']) {
    const fp = path.join(dir, f);
    if (fs.existsSync(fp)) { data = JSON.parse(fs.readFileSync(fp, 'utf8')); console.log('источник: ' + f); break; }
  }
  if (!data) throw new Error('нет данных ru');
  const seen = new Set();
  for (const e of data) {
    const ch = e.emoji || e.unicode;
    const name = e.label || e.annotation || '';
    if (!ch || !name) continue;
    // группы: 0 смайлы, 1 люди, 2 компоненты, 9 флаги — не нужны для товаров
    if (e.group === 0 || e.group === 1 || e.group === 2 || e.group === 9) continue;
    if (seen.has(ch)) continue;
    seen.add(ch);
    const tags = (e.tags || []).join(' ');
    list.push([ch, (name + ' ' + tags).toLowerCase()]);
  }
  console.log('эмодзи в базе: ' + list.length);
} catch (err) {
  console.log('База эмодзи недоступна: ' + err.message);
}
fs.writeFileSync(OUT, 'window.EMOJI_RU = ' + JSON.stringify(list) + ';\n');
fs.rmSync(TMP, { recursive: true, force: true });
