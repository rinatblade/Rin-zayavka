/* Скачивает русские шрифты из npm-пакетов @fontsource и пишет www/fonts/fonts.js.
   Запускается в GitHub Actions перед сборкой. Недоступные шрифты пропускаются. */
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const OUT = path.join(__dirname, '..', 'app', 'src', 'main', 'assets', 'www', 'fonts');
const TMP = path.join(__dirname, '..', '.fonttmp');

// [id пакета fontsource, название в приложении, масштаб размера]
const CANDIDATES = [
  ['roboto', 'Roboto', 1],
  ['pt-sans', 'PT Sans', 1],
  ['pt-serif', 'PT Serif', 1],
  ['playfair-display', 'Playfair Display', 0.95],
  ['lora', 'Lora', 1],
  ['merriweather', 'Merriweather', 0.92],
  ['oswald', 'Oswald', 1.05],
  ['montserrat', 'Montserrat', 0.95],
  ['comfortaa', 'Comfortaa', 0.95],
  ['caveat', 'Caveat — рукописный', 1.2],
  ['marck-script', 'Marck Script — каллиграфия', 1.15],
  ['pacifico', 'Pacifico — округлый', 0.95],
  ['lobster', 'Lobster', 1],
  ['neucha', 'Neucha — от руки', 1.1],
  ['bad-script', 'Bad Script — прописной', 1.05],
  ['amatic-sc', 'Amatic SC — тонкий', 1.35],
  ['russo-one', 'Russo One — строгий', 0.9],
  ['jura', 'Jura — технический', 1],
  ['ruslan-display', 'Ruslan Display — старинный', 1],
  ['underdog', 'Underdog — игривый', 1],
  ['philosopher', 'Philosopher', 1],
  ['yeseva-one', 'Yeseva One — изящный', 0.95],
  ['cormorant', 'Cormorant — классика', 1.1],
  ['kelly-slab', 'Kelly Slab', 0.95],
  ['marmelad', 'Marmelad — мягкий', 0.95],
  ['pangolin', 'Pangolin — детский', 1.05],
  ['oranienbaum', 'Oranienbaum — афишный', 1],
  ['stalinist-one', 'Stalinist One — плакатный', 0.7],
  ['press-start-2p', 'Press Start — пиксельный', 0.6],
  ['exo-2', 'Exo 2', 1],
  ['alice', 'Alice — книжный', 1],
  ['fira-sans', 'Fira Sans', 1],
  ['ubuntu-condensed', 'Ubuntu Condensed', 1.05],
  ['rubik', 'Rubik', 1],
  ['tinos', 'Tinos — как Times', 1],
  ['didact-gothic', 'Didact Gothic', 1],
  ['scada', 'Scada', 1],
  ['seymour-one', 'Seymour One — афиша', 0.9]
];

fs.mkdirSync(OUT, { recursive: true });
fs.rmSync(TMP, { recursive: true, force: true });
fs.mkdirSync(TMP, { recursive: true });
fs.writeFileSync(path.join(TMP, 'package.json'), '{"name":"f","version":"1.0.0"}');

const result = [];
for (const [id, name, scale] of CANDIDATES) {
  try {
    cp.execSync('npm install --no-audit --no-fund --silent @fontsource/' + id, { cwd: TMP, stdio: 'pipe', timeout: 120000 });
  } catch (e) {
    console.log('skip (npm) ' + id);
    continue;
  }
  const dir = path.join(TMP, 'node_modules', '@fontsource', id, 'files');
  const cyr = id + '-cyrillic-400-normal.woff2';
  const lat = id + '-latin-400-normal.woff2';
  if (!fs.existsSync(path.join(dir, cyr))) {
    console.log('skip (no cyrillic) ' + id);
    continue;
  }
  fs.copyFileSync(path.join(dir, cyr), path.join(OUT, cyr));
  const entry = { id, name, cyr, scale };
  if (fs.existsSync(path.join(dir, lat))) {
    fs.copyFileSync(path.join(dir, lat), path.join(OUT, lat));
    entry.lat = lat;
  }
  result.push(entry);
  console.log('ok ' + id);
}

fs.writeFileSync(path.join(OUT, 'fonts.js'), 'window.FONT_LIST = ' + JSON.stringify(result, null, 1) + ';\n');
fs.rmSync(TMP, { recursive: true, force: true });
console.log('Шрифтов: ' + result.length);
if (result.length < 20) {
  console.error('Меньше 20 шрифтов!');
  process.exit(1);
}
