import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = ['app.js', 'market.js', 'test.js', 'acct.js'].map(f => fs.readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n');
test('每一頁的函式是直接呼叫的，裡面不能用 use 開頭的函式，不然換頁時整頁會壞掉', () => {
  const list = /const \[title, sub, body\] = \{([^}]*)\}/.exec(src)[1].split(',').map(s => s.split(':')[1].trim()); assert.ok(list.length >= 11);
  for (const name of new Set(list)) {
    const i = src.search(new RegExp(`^(export )?function ${name}\\(`, 'm')); assert.ok(i >= 0, name);
    const body = src.slice(i, i + src.slice(i).search(/\}\n(?=\S|\n)/) + 1); assert.doesNotMatch(body, /\buse[A-Z]\w*\(/, `${name} 裡面用了 use 開頭的函式`);
  }
  const app = src.slice(src.indexOf('function App()')), at = app.indexOf('const [title, sub, body]'); assert.ok(app.slice(0, at).includes("x.macro = useData('macro')"));
});
