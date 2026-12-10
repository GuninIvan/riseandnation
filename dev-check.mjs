// Проверка кода «Стратег Гейма» без браузера — для нейросети перед каждой выдачей.
// Что ловит: импорт имени, которого файл не экспортирует (игра не запустится вовсе); запись в импортированную
// переменную (в браузере — ошибка в момент записи); неизвестные имена (опечатки, забытый импорт).
// Как запустить: в любой рабочей папке `npm i @babel/parser @babel/traverse`, скопировать туда этот файл
// и выполнить `node dev-check.mjs <путь к папке strateg-game>`. Ответ «✓ …» — всё сходится.
// Браузерные имена, которые можно не объявлять, перечислены в KNOWN; GAME_VER задаёт index.html.
import fs from 'fs';
import path from 'path';
import { parse } from '@babel/parser';
import _traverse from '@babel/traverse';
const traverse = _traverse.default || _traverse;
const DIR = process.argv[2];
const JS = fs.existsSync(path.join(DIR, 'js')) ? path.join(DIR, 'js') : DIR; // с v19 файлы кода лежат рядом с index.html
const files = fs.readdirSync(JS).filter((f) => f.endsWith('.js'));
// имена браузера и языка, которые можно не объявлять
const KNOWN = new Set(('window document navigator location localStorage sessionStorage performance console Math JSON Object Array String Number Boolean Symbol Map Set WeakMap WeakSet Promise Date RegExp Error TypeError RangeError ' +
  'Float32Array Float64Array Int8Array Int16Array Int32Array Uint8Array Uint8ClampedArray Uint16Array Uint32Array ArrayBuffer DataView BigInt Infinity NaN undefined isFinite isNaN parseInt parseFloat encodeURIComponent decodeURIComponent ' +
  'setTimeout clearTimeout setInterval clearInterval requestAnimationFrame cancelAnimationFrame queueMicrotask structuredClone fetch Response Request Headers URL URLSearchParams Blob File FileReader Image ImageData ImageBitmap createImageBitmap ' +
  'CompressionStream DecompressionStream TextEncoder TextDecoder atob btoa addEventListener removeEventListener dispatchEvent devicePixelRatio innerWidth innerHeight matchMedia getComputedStyle alert confirm prompt globalThis self ' +
  'HTMLElement HTMLCanvasElement OffscreenCanvas Event CustomEvent KeyboardEvent PointerEvent Peer Telegram GAME_VER Intl Proxy Reflect arguments').split(/\s+/));
const mods = {}; let bad = 0;
const err = (f, m) => { bad++; console.log('✗ ' + f + ': ' + m); };
for (const f of files) {
  const code = fs.readFileSync(path.join(JS, f), 'utf8');
  let ast; try { ast = parse(code, { sourceType: 'module', allowAwaitOutsideFunction: true }); } catch (e) { err(f, 'синтаксис: ' + e.message); continue; }
  const m = { exports: new Set(), imports: [], ast, code };
  for (const st of ast.program.body) {
    if (st.type === 'ExportNamedDeclaration') { if (st.declaration) { const d = st.declaration; if (d.id) m.exports.add(d.id.name); else for (const x of d.declarations || []) m.exports.add(x.id.name); } for (const s of st.specifiers) { const n = s.exported.name; if (m.exports.has(n)) err(f, 'экспорт дважды: ' + n); m.exports.add(n); } }
    if (st.type === 'ImportDeclaration') m.imports.push(st);
  }
  mods[f] = m;
}
for (const [f, m] of Object.entries(mods)) {
  for (const st of m.imports) {
    const src = st.source.value; if (!src.startsWith('./')) continue;
    const tf = src.slice(2); if (!mods[tf]) { err(f, 'импорт из несуществующего файла ' + src); continue; }
    for (const s of st.specifiers) if (s.type === 'ImportSpecifier' && !mods[tf].exports.has(s.imported.name)) err(f, `${tf} не экспортирует ${s.imported.name}`);
  }
  traverse(m.ast, {
    Program(p) {
      for (const [n, bd] of Object.entries(p.scope.bindings)) if (bd.kind === 'module') for (const v of bd.constantViolations) err(f, `строка ${v.node.loc.start.line}: запись в импортированное имя ${n} (так нельзя — нужно поле объекта или set-функция)`);
    },
    ReferencedIdentifier(p) { const n = p.node.name; if (!p.scope.hasBinding(n, true) && !KNOWN.has(n)) err(f, `строка ${p.node.loc.start.line}: неизвестное имя ${n}`); },
  });
}
// кто не используется: экспорт, который никто не импортирует (не ошибка, просто сведения)
const used = new Set(); for (const m of Object.values(mods)) for (const st of m.imports) for (const s of st.specifiers) if (s.imported) used.add(st.source.value.slice(2) + ':' + s.imported.name);
let unused = []; for (const [f, m] of Object.entries(mods)) for (const e of m.exports) if (!used.has(f + ':' + e)) unused.push(f + ':' + e);
console.log(bad ? `Найдено ошибок: ${bad}` : `✓ ${files.length} файлов: импорты и экспорты сходятся, неизвестных имён нет`, unused.length ? `; лишних экспортов: ${unused.length} (${unused.slice(0, 8).join(' ')})` : '');
process.exit(bad ? 1 : 0);
