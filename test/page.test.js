import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { ACTS, BANG_AT } from '../src/core/Timeline.js';

const root = new URL('../', import.meta.url), html = readFileSync(new URL('index.html', root), 'utf8');
const at = (path) => new URL(`public${path}`, root);

test('every line of narration belongs to its act and has time to be read', () => {
  let last = 0, count = 0;
  for (const a of ACTS) {
    const section = html.split(`data-act="${a.id}"`)[1].split('</section>')[0];
    for (const [, from, to] of section.matchAll(/data-from="([\d.]+)" data-to="([\d.]+)"/g)) {
      const f = +from, t = +to; count++;
      assert.ok(f >= last, `${a.id} ${from} overlaps the line before`); assert.ok(t - f >= 0.018, `${a.id} ${from} is too short`);
      assert.ok(f >= a.start - 0.002 && t <= a.end + 0.0001, `${a.id} ${from}-${to} leaves its act`); last = t;
      if (a.id === 'bang') assert.ok(t < BANG_AT || f > BANG_AT, 'nothing is on screen at the flash');
    }
  }
  assert.ok(count >= 16);
});

test('the page has one h1, nine sections and complete sharing tags', () => {
  assert.equal(html.match(/<h1/g).length, 1); assert.equal(html.match(/class="act"/g).length, 9);
  for (const tag of ['rel="canonical"', 'og:title', 'og:description', 'og:image', 'og:url', 'twitter:card', 'twitter:image', 'name="description"', 'theme-color']) assert.ok(html.includes(tag), tag);
  assert.ok(!html.includes('purvang.vercel.app')); assert.ok(html.includes('https://purvang.app/')); assert.ok(html.includes('https://purvang-anima.vercel.app')); assert.ok(html.includes('https://purvang-halcyon.vercel.app'));
});

test('every still, icon and font the page names exists, and the share image is small', () => {
  for (const [, path] of html.matchAll(/(?:src|href)="(\/(?!\/|src\/)[^"]+)"/g)) assert.ok(existsSync(at(path)), path);
  for (let i = 1; i <= 9; i++) assert.ok(existsSync(at(`/plates/small/${i}.webp`)));
  assert.ok(statSync(at('/og.jpg')).size < 300 * 1024);
});

test('no animation squashes an element through zero, which stalls painting', () => {
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  for (const [, name, body] of css.matchAll(/@keyframes\s+(\S+)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)) assert.ok(!/scale[XY]?\(\s*-|scale:\s*-/.test(body), name);
});
