import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { publicationNotes } from '../src/data/publication-notes.ts';

const root = resolve('dist');
const origin = 'https://jeremytorrent.com';
const routes = ['/', '/research/', '/publications/', '/about/', '/contact/', '/fr/'];
const read = (relativePath) => readFileSync(resolve(root, relativePath), 'utf8');
const htmlFiles = readdirSync(root, { recursive: true }).filter((file) => file.endsWith('.html'));

for (const route of routes) assert(existsSync(resolve(root, route.slice(1), 'index.html')), route);
const sitemap = read('sitemap.xml');
const indexed = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
const library = 'bibliotheque/index.html';
assert(htmlFiles.includes(library), 'Missing private library entry');
assert(!indexed.some(link => link.includes('/bibliotheque/')), 'Private address in sitemap');
assert.equal(indexed.length, new Set(indexed).size, 'Duplicate sitemap URL');
assert.equal(indexed.length, htmlFiles.length - 2, 'Every public page appears in the sitemap');
for (const [, date] of sitemap.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)) {
  assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
  assert(date <= new Date().toISOString().slice(0, 10), `Future sitemap date: ${date}`);
}
assert.match(read('robots.txt'), /Sitemap: https:\/\/jeremytorrent\.com\/sitemap\.xml/);

const titles = new Set();
const descriptions = new Set();
for (const file of htmlFiles) {
  const html = read(file);
  const csp = html.match(/<meta http-equiv="content-security-policy" content="([^"]+)">/i)?.[1];
  assert(csp?.includes("default-src 'self'") && csp.includes("object-src 'none'"), `Missing CSP: ${file}`);
  assert(!csp.includes("'unsafe-inline'"), `Unsafe inline sources allowed: ${file}`);
  assert(!/<[^<>]+\sstyle="/.test(html), `Inline style blocked by CSP: ${file}`);
  for (const [, script] of html.matchAll(/<script type="module">([^<]+)<\/script>/g)) {
    const hash = createHash('sha256').update(script).digest('base64');
    assert(csp.includes(`'sha256-${hash}'`), `Inline module blocked by CSP: ${file}`);
  }
  if (file === library) {
    assert.match(html, /name="robots" content="noindex, nofollow, noarchive"/);
    assert.match(html, /name="referrer" content="no-referrer"/);
    const directives = csp.split(';').map(x => x.trim());
    for (const directive of ["connect-src 'self' https://kombunjdtuxlruryxhpb.supabase.co https://api.crossref.org https://api.datacite.org", "img-src 'self' data:", "frame-src blob:", "form-action 'none'", "worker-src 'none'"]) {
      assert(directives.includes(directive), 'Unexpected private library CSP policy: ' + directive);
    }
    assert(!csp.includes("'unsafe-eval'"), 'Do not allow dynamic script evaluation');
    continue;
  }
  assert(!html.includes('/bibliotheque/'), 'Private route exposed on a public page');
  if (file === '404.html') {
    assert.match(html, /name="robots" content="noindex"/);
    continue;
  }
  const path = '/' + file.replaceAll('\\', '/').replace(/index\.html$/, '');
  const canonical = origin + path;
  assert(!/<meta name="robots"[^>]*noindex/i.test(html), `Public page excluded: ${file}`);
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
    assert(person.sameAs.includes('https://swisstalentmonitor.ch/people/jeremy-torrent/'));
    assert.equal(person.alternateName, 'Jérémy Torrent');
    assert(html.includes('href="/fr/" lang="fr" hreflang="fr"'), 'No direct link to the French profile');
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
  const person = graph.find((entry) => entry['@type'] === 'Person');
  for (const credential of person.hasCredential) {
    assert(html.includes(credential.name), `Missing visible credential: ${credential.name} in ${file}`);
  }
  for (const name of ['Aopik Xamax', 'Oxford Executive Leadership Programme', language === 'fr' ? 'Entraîneur principal de football' : 'Head Coach (Football)', '2020–2026']) {
    assert(html.includes(name), `Missing career entry: ${name} in ${file}`);
  }
  const affiliation = language === 'fr'
    ? 'HE-Arc, HES-SO Haute école spécialisée de Suisse occidentale'
    : 'HE-Arc, HES-SO University of Applied Sciences and Arts Western Switzerland';
  assert(html.includes(`<dd>${affiliation}, ${language === 'fr' ? 'depuis 2026' : '2026–present'}</dd>`), `Incorrect current affiliation: ${file}`);
  assert(html.includes(`<dd>${affiliation}, 2023–2026</dd>`), `Inconsistent prior affiliation: ${file}`);
  assert(html.includes('<dt>Oxford Executive Leadership Programme</dt>'), `Oxford title must be plain text: ${file}`);
  assert(!html.includes('oxford-executive-leadership-programme'), `Oxford link still present: ${file}`);
  assert(!html.includes('Board-level responsibility for a competitive esports initiative') && !html.includes('Au sein du conseil, j’étais chargé'), `Aopik description still present: ${file}`);
  assert(!html.includes('Haute École Arc Santé'), `Old affiliation still present: ${file}`);
  for (const name of ['IUMMI', 'TORRENT Investments', 'AFF-FFV']) {
    assert(!html.includes(name), `Removed career entry: ${name} still present in ${file}`);
  }
}

const bibliography = read('publications/index.html');
const research = read('research/index.html');
const noteDois = new Set();
const notePaths = new Set();
for (const { slug, doi } of publicationNotes) {
  const path = `/publications/${slug}/`;
  assert(!noteDois.has(doi) && !notePaths.has(path), `Duplicate article: ${doi}`);
  noteDois.add(doi);
  notePaths.add(path);
  const html = read(path.slice(1) + 'index.html');
  assert(bibliography.includes(`href="${path}"`), `No bibliography link: ${path}`);
  assert(research.includes(`href="${path}"`), `No research link: ${path}`);
  assert(html.includes(`name="citation_doi" content="${doi}"`), `Incorrect DOI: ${path}`);
  assert(html.includes(`href="https://doi.org/${doi}"`), `Missing publisher link: ${path}`);
  for (const field of ['title', 'publication_date', 'journal_title']) {
    assert(html.includes(`name="citation_${field}"`), `Missing ${field}: ${path}`);
  }
  const graph = JSON.parse(html.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)[1])['@graph'];
  const article = graph.find((item) => item['@type'] === 'ScholarlyArticle');
  assert.equal(article?.identifier?.value, doi);
  assert.equal(article.url, origin + path);
  assert.equal(article.author.length, [...html.matchAll(/name="citation_author"/g)].length);
  assert.equal(article.author.filter((author) => author['@id'] === origin + '/#person').length, 1);
}
console.log(`Verified ${noteDois.size} research notes, their authors, DOIs and internal links.`);
const rows = [...bibliography.matchAll(/data-work-type="[^"]+"/g)].length;
const citations = [...bibliography.matchAll(/<summary>APA 7 reference<\/summary>/g)].length;
const doiLinks = [...bibliography.matchAll(/>DOI (10\.[^<]+)<\/a>/g)].map((match) => match[1]);
assert.equal(rows, citations, 'Each work has an APA reference in the static HTML');
assert.equal(doiLinks.length, new Set(doiLinks).size, 'Duplicate DOI in the bibliography');
assert(bibliography.includes(`>${rows} works<`), 'The total matches the published bibliography');
console.log(`Verified ${indexed.length} indexable pages, ${rows} static citations and all local links.`);
