import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve('dist');
const origin = 'https://jeremytorrent.com';
const routes = ['/', '/research/', '/publications/', '/about/', '/contact/', '/fr/'];
const read = (relativePath) => readFileSync(resolve(root, relativePath), 'utf8');
const htmlFiles = readdirSync(root, { recursive: true }).filter((file) => file.endsWith('.html'));

for (const route of routes) assert(existsSync(resolve(root, route.slice(1), 'index.html')), route);
const sitemap = read('sitemap.xml');
const indexed = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
assert.equal(indexed.length, new Set(indexed).size, 'Duplicate sitemap URL');
assert.equal(indexed.length, htmlFiles.length - 1, 'Every public page appears in the sitemap');
assert.match(read('robots.txt'), /Sitemap: https:\/\/jeremytorrent\.com\/sitemap\.xml/);

const titles = new Set();
const descriptions = new Set();
for (const file of htmlFiles) {
  const html = read(file);
  if (file === '404.html') {
    assert.match(html, /name="robots" content="noindex"/);
    continue;
  }
  const path = '/' + file.replaceAll('\\', '/').replace(/index\.html$/, '');
  const canonical = origin + path;
  assert(indexed.includes(canonical), `Missing from sitemap: ${canonical}`);
  assert(html.includes(`rel="canonical" href="${canonical}"`), `Wrong canonical: ${file}`);
  assert.equal([...html.matchAll(/<h1(?:\s[^>]+)?>/g)].length, 1, `Expected one H1: ${file}`);
  const title = html.match(/<title>([^<]+)<\/title>/)?.[1];
  const description = html.match(/name="description" content="([^"]+)"/)?.[1];
  assert(title && !titles.has(title), `Missing or duplicate title: ${file}`);
  assert(description && !descriptions.has(description), `Missing or duplicate description: ${file}`);
  titles.add(title);
  descriptions.add(description);
  const jsonLd = html.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)?.[1];
  assert(jsonLd, `Missing JSON-LD: ${file}`);
  const graph = JSON.parse(jsonLd)['@graph'];
  assert(graph.length > 0, `Missing graph nodes: ${file}`);
  if (file === 'index.html') {
    const person = graph.find((entry) => entry['@type'] === 'Person');
    assert.equal(person?.['@id'], origin + '/#person');
    assert(person.sameAs.includes('https://orcid.org/0000-0003-3545-5788'));
  }
  for (const [, target] of html.matchAll(/(?:href|src)="(\/(?!\/)[^"]*)"/g)) {
    const { pathname, hash } = new URL(target, origin);
    const relative = pathname.endsWith('/') ? `${pathname.slice(1)}index.html` : pathname.slice(1);
    assert(existsSync(resolve(root, relative)), `${file} links to missing file ${relative}`);
    if (hash) {
      assert(read(relative).includes(`id="${decodeURIComponent(hash.slice(1))}"`), `Broken anchor in ${file}: ${target}`);
    }
  }
}

for (const [file, language, switchPath] of [
  ['about/index.html', 'en', '/fr/'],
  ['fr/index.html', 'fr', '/about/'],
]) {
  const html = read(file);
  assert(html.includes(`<html lang="${language}">`), `Incorrect HTML language: ${file}`);
  for (const [hreflang, path] of [['en', '/about/'], ['fr', '/fr/'], ['x-default', '/about/']]) {
    assert(html.includes(`rel="alternate" hreflang="${hreflang}" href="${origin}${path}"`),
      `Missing alternate for ${hreflang}: ${file}`);
  }
  assert(html.includes(`class="language-switch" href="${switchPath}"`), `Missing language switch: ${file}`);
  const { '@graph': graph } = JSON.parse(html.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)[1]);
  const profile = graph.find((entry) => entry['@type'] === 'ProfilePage');
  assert.equal(profile?.inLanguage, language);
  assert.equal(profile?.mainEntity?.['@id'], origin + '/#person');
}

const bibliography = read('publications/index.html');
const rows = [...bibliography.matchAll(/data-work-type="[^"]+"/g)].length;
const citations = [...bibliography.matchAll(/<summary>APA 7 reference<\/summary>/g)].length;
const doiLinks = [...bibliography.matchAll(/>DOI (10\.[^<]+)<\/a>/g)].map((match) => match[1]);
assert.equal(rows, citations, 'Each work has an APA reference in the static HTML');
assert.equal(doiLinks.length, new Set(doiLinks).size, 'Duplicate DOI in the bibliography');
assert(bibliography.includes(`>${rows} works<`), 'The total matches the published bibliography');
console.log(`Verified ${indexed.length} indexable pages, ${rows} static citations and all local links.`);
