import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { minify as minifyHtml } from 'html-minifier-terser';
import CleanCSS from 'clean-css';
import { minify as minifyJs } from 'terser';
import { parse, serialize } from 'parse5';
import chokidar from 'chokidar';

// Исходники остаются на месте; сборка всегда идёт в новую временную папку.
const root = fileURLToPath(new URL('../', import.meta.url));
const dist = path.join(root, 'dist');
const temp = path.join(root, '.dist-tmp');
const backup = path.join(root, '.dist-prev');
const watchMode = process.argv.includes('--watch');
const compressImages = process.argv.includes('--compress-images');
const strict = process.argv.includes('--strict');
const inputs = ['index.html', 'css', 'js', 'fonts', 'images'];
const posix = path.posix;
const imageExt = new Set(['.webp', '.png', '.jpg', '.jpeg']);
const slash = p => p.split(path.sep).join('/');

async function exists(p) {
  try { await fs.access(p); return true; } catch { return false; }
}

async function list(dir) {
  const entries = await fs.readdir(path.join(root, dir), { withFileTypes: true });
  const result = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const relative = posix.join(dir, entry.name);
    if (entry.isDirectory()) result.push(...await list(relative));
    else if (entry.isFile() && !entry.name.startsWith('.')) result.push(relative);
  }
  return result;
}

function hashedName(file, bytes) {
  const ext = posix.extname(file);
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
  return file.slice(0, file.length - ext.length) + '.' + hash + ext;
}

function percent(before, after) {
  return before ? Number(((1 - after / before) * 100).toFixed(2)) : 0;
}

async function build() {
  const started = Date.now();
  const manifest = new Map();
  const report = [];
  const missing = new Map();
  await fs.rm(temp, { recursive: true, force: true });
  await fs.mkdir(temp, { recursive: true });

  // Хэшируется результат преобразования, а не исходный файл.
  async function emit(file, before, after, operation, fingerprint = true) {
    const output = fingerprint ? hashedName(file, after) : file;
    const target = path.join(temp, output);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, after);
    manifest.set(file, output);
    report.push({ file, output, operation, before: before.length, after: after.length,
      saved: before.length - after.length, percent: percent(before.length, after.length) });
  }

  // Допустимы относительные ссылки, в том числе ../fonts/ и data-src галереи.
  // Внешние URL, mailto:, tel:, якоря и параметры не затрагиваются.
  function resolve(url, owner) {
    if (!url || /^(?:[a-z][a-z\d+.-]*:|\/\/|#|\/)/i.test(url)) return { url };
    const match = url.match(/^([^?#]+)(.*)$/);
    if (!match) return { url };
    let decoded;
    try { decoded = decodeURIComponent(match[1]); } catch { return { url }; }
    const source = posix.normalize(posix.join(posix.dirname(owner), decoded));
    if (source.startsWith('../')) return { url };
    if (source === 'index.html') return { url };
    if (!manifest.has(source)) {
      missing.set(source, owner);
      return { url, missing: true, source };
    }
    const relative = posix.relative(posix.dirname(owner), manifest.get(source));
    return { url: relative.split('/').map(encodeURIComponent).join('/') + match[2] };
  }

  let sharp;
  if (compressImages) {
    try { sharp = (await import('sharp')).default; }
    catch { throw new Error('Для --compress-images нужен sharp. Выполни npm install sharp.'); }
  }

  async function imageOrCopy(file) {
    const before = await fs.readFile(path.join(root, file));
    let after = before;
    let operation = 'copy';
    const ext = posix.extname(file).toLowerCase();
    // Логотипы, иконки и шрифты копируются без потерь; работы — только по флагу.
    if (sharp && file.startsWith('images/content/') && imageExt.has(ext)) {
      let pipeline = sharp(before).rotate();
      if (ext === '.webp') pipeline = pipeline.webp({ quality: 90, alphaQuality: 100, effort: 5 });
      if (ext === '.jpg' || ext === '.jpeg') pipeline = pipeline.jpeg({ quality: 90, mozjpeg: true });
      if (ext === '.png') pipeline = pipeline.png({ compressionLevel: 9, adaptiveFiltering: true });
      const candidate = await pipeline.toBuffer();
      if (candidate.length < before.length) { after = candidate; operation = 'sharp'; }
      else operation = 'copy (already optimized)';
    }
    await emit(file, before, after, operation);
  }

  async function javascript(file) {
    const before = await fs.readFile(path.join(root, file));
    // Не переименовываем верхнеуровневые переменные: config.js и form.js
    // — обычные скрипты, а не ES-модули; GSAP оставляет глобальный window.gsap.
    const result = await minifyJs(before.toString('utf8'), {
      toplevel: false, compress: { toplevel: false },
      mangle: { toplevel: false }, format: { comments: /^!|@license|@preserve/i }
    });
    if (typeof result.code !== 'string') throw new Error('Terser: ' + file);
    const candidate = Buffer.from(result.code);
    await emit(file, before, candidate.length <= before.length ? candidate : before,
      candidate.length <= before.length ? 'terser' : 'copy (already minified)');
  }

  async function stylesheet(file) {
    const before = await fs.readFile(path.join(root, file));
    // Все изображения и шрифты уже хэшированы. CSS сохраняет свою папку.
    const rewritten = before.toString('utf8').replace(
      /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/gi,
      (full, double, single, plain) => {
        const original = (double ?? single ?? plain).trim();
        const result = resolve(original, file);
        if (result.missing) {
          // Отсутствующие у исходного архива фотографии фона не дают 404:
          // CSS сохраняет градиент. После добавления фото следующий build его включит.
          if (/^images\/content\/(hero-bg|forest-bg)\./.test(result.source)) return 'none';
          return full;
        }
        return result.url === original ? full : 'url("' + result.url + '")';
      });
    const result = new CleanCSS({ level: 1, rebase: false, inline: false,
      format: { breaks: { afterComment: false } } }).minify(rewritten);
    if (result.errors.length) throw new Error(file + ': ' + result.errors.join('; '));
    if (result.warnings.length) console.warn(file, ...result.warnings);
    await emit(file, before, Buffer.from(result.styles), 'clean-css');
  }

  async function html() {
    const file = 'index.html';
    const before = await fs.readFile(path.join(root, file));
    const tree = parse(before.toString('utf8'));
    function visit(node) {
      if (node.attrs) {
        node.attrs = node.attrs.filter(attr => {
          if (!['href', 'src', 'data-src', 'poster'].includes(attr.name)) return true;
          const result = resolve(attr.value, file);
          // Не запрашиваем несуществующие дополнительные работы;
          // предусмотренный в исходнике текст-заполнитель остаётся видимым.
          if (attr.name === 'data-src' && result.missing) return false;
          attr.value = result.url;
          return true;
        });
      }
      for (const child of node.childNodes ?? []) visit(child);
      if (node.content) visit(node.content);
    }
    visit(tree);
    const result = await minifyHtml(serialize(tree), {
      collapseWhitespace: true, conservativeCollapse: true,
      removeComments: true, removeOptionalTags: false,
      removeAttributeQuotes: false, minifyCSS: true, minifyJS: true
    });
    await emit(file, before, Buffer.from(result), 'html-minifier-terser', false);
  }

  try {
    // Порядок важен: изображения/шрифты → JS → CSS → HTML.
    for (const dir of ['images', 'fonts']) {
      if (await exists(path.join(root, dir))) {
        for (const file of await list(dir)) await imageOrCopy(file);
      }
    }
    for (const file of await list('js')) {
      if (file.endsWith('.js')) await javascript(file);
      else await imageOrCopy(file);
    }
    for (const file of await list('css')) {
      if (file.endsWith('.css')) await stylesheet(file);
      else await imageOrCopy(file);
    }
    await html();
    const missingFiles = [...missing].map(([file, referencedBy]) => ({ file, referencedBy }));
    if (strict && missingFiles.length) {
      throw new Error('Не найдены исходные файлы:\n' + missingFiles.map(x => x.file).join('\n'));
    }
    const before = report.reduce((n, r) => n + r.before, 0);
    const after = report.reduce((n, r) => n + r.after, 0);
    const totals = { before, after, saved: before - after, percent: percent(before, after) };
    const json = { generatedAt: new Date().toISOString(), compressImages, totals,
      files: report, missing: missingFiles };
    await fs.writeFile(path.join(temp, 'manifest.json'), JSON.stringify(Object.fromEntries(manifest), null, 2));
    await fs.writeFile(path.join(temp, 'build-report.json'), JSON.stringify(json, null, 2));
    const markdown = [
      '# Отчёт минификации', '',
      'Все размеры — в байтах; служебные отчёты не входят в сумму.', '',
      '| Исходник | Результат | Метод | До | После | Экономия | % |',
      '|---|---|---|---:|---:|---:|---:|',
      ...report.map(r => [r.file, r.output, r.operation, r.before, r.after, r.saved, r.percent].join(' | ')).map(r => '| ' + r + ' |'),
      '', 'Итого: ' + before + ' → ' + after + ' байт (' + totals.percent + '%).',
      '', '## Отсутствующие исходные изображения/ссылки',
      ...missingFiles.map(r => '- ' + r.file + ' (из ' + r.referencedBy + ')'),
      ...(missingFiles.length ? [] : ['Нет.'])
    ].join('\n');
    await fs.writeFile(path.join(temp, 'build-report.md'), markdown + '\n');

    // Сохраняем предыдущий dist, пока не закончилась успешная пересборка.
    await fs.rm(backup, { recursive: true, force: true });
    if (await exists(dist)) await fs.rename(dist, backup);
    try { await fs.rename(temp, dist); }
    catch (error) {
      if (await exists(backup)) await fs.rename(backup, dist);
      throw error;
    }
    await fs.rm(backup, { recursive: true, force: true });
    console.table(report.map(r => ({ file: r.file, before: r.before, after: r.after, saved: r.saved, '%': r.percent })));
    console.log('Готово: dist/ — ' + before + ' → ' + after + ' байт; экономия ' + totals.percent + '%; ' + (Date.now() - started) + ' мс.');
    if (missingFiles.length) console.warn('Не найдены исходные файлы:\n' + missingFiles.map(x => '  ' + x.file).join('\n'));
    console.log('Отчёт: dist/build-report.md и dist/build-report.json');
  } catch (error) {
    await fs.rm(temp, { recursive: true, force: true });
    throw error;
  }
}

// Debounce + последовательная очередь: изменения во время сборки не теряются.
async function watch() {
  const watcher = chokidar.watch(inputs.map(file => path.join(root, file)), { ignoreInitial: true });
  let timer;
  let running = false;
  let pending = false;
  async function rebuild() {
    pending = true;
    if (running) return;
    running = true;
    while (pending) {
      pending = false;
      try { await build(); } catch (error) { console.error(error.message); }
    }
    running = false;
  }
  watcher.on('all', () => { clearTimeout(timer); timer = setTimeout(rebuild, 200); });
  watcher.on('error', error => console.error(error));
  watcher.on('ready', () => {
    console.log('Watch: наблюдение за index.html, css/, js/, fonts/, images/. Ctrl+C — выход.');
    void rebuild();
  });
  process.once('SIGINT', async () => { clearTimeout(timer); await watcher.close(); process.exit(0); });
}

if (watchMode) await watch();
else {
  try { await build(); }
  catch (error) { console.error('Ошибка сборки:', error.message); process.exitCode = 1; }
}
