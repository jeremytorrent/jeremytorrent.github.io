import { delivered, mergeNote } from '../src/carnet/study.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  doiInput,
  doiKey,
  duplicateIndex,
  fromRIS,
  lookupDOI,
  extractDOIs,
  maxDois,
} from '../src/carnet/references.ts';
import type { Entry } from '../src/carnet/types.ts';
test('Validate and deduplicate DOI identifiers before any metadata lookup', () => {
  assert.deepEqual(doiInput('DOI: 10.1000/Example, https://doi.org/10.1000/example'), [
    '10.1000/example',
  ]);
  for (const raw of [
    'https://other.invalid/file.pdf',
    '10.1000/x?access=foo',
    '10.1000/../other',
    '10.1000/example#section',
  ])
    assert.equal(doiKey(raw), '');
  assert.throws(() =>
    doiInput(Array.from({ length: maxDois + 1 }, (_, i) => '10.1000/item' + i).join('\n')),
  );
});
test('RIS import extracts article metadata and keeps only secure links', () => {
  const { results } = fromRIS(
    'TY  - JOUR\nTI  - An example\nAU  - A. Author\nPY  - 2024\nDO  - 10.1000/example\nAB  - First part\n  and second part\nUR  - file:///tmp/example.pdf\nUR  - https://example.org/paper\nER  -\n',
  );
  assert.equal(results.length, 1);
  assert.equal(results[0].summary, 'First part and second part');
  assert.deepEqual(
    results[0].links.map((l) => l.url),
    ['https://doi.org/10.1000/example', 'https://example.org/paper'],
  );
  const entry = { ...results[0], id: 'example' } as Entry;
  const idx = duplicateIndex([entry]);
  assert.equal(idx.find({ ...entry, title: 'New title' }), entry);
  assert.equal(idx.find({ ...entry, title: 'AN EXAMPLE.', links: [] }), entry);
});

test('Recognize DOI lists, pasted references and CSV fields without appending private data', () => {
  const batch = Array.from({ length: 250 }, (_, i) => '10.1234/doi' + i);
  assert.deepEqual(doiInput(batch.join(';')), batch);
  const sample = [
    'DOI;Private column',
    '"10.5555/Journal";Internal notes',
    'Author (2026). Example. (https://doi.org/10.1234%2FABC.42).',
    'p. 42, doi:10.5555/journal;notes',
    '10.5281/zenodo.1234?utm_source=private',
    '10.1000/one\t10.2000/two#private',
    'https://doi.org/10.1000/S1234(19)00012-3,10.1234/(ABC)',
    '10.1000/../../nope',
  ].join('\n');
  assert.deepEqual(extractDOIs(sample), {
    ids: [
      '10.5555/journal',
      '10.1234/abc.42',
      '10.5281/zenodo.1234',
      '10.1000/one',
      '10.2000/two',
      '10.1000/s1234(19)00012-3',
      '10.1234/(abc)',
    ],
    repeated: 1,
    ignored: 1,
  });
  assert.throws(() => doiInput('no identifier'));
});
test('Two versions under different DOI identifiers may have the same title', () => {
  const [existing, other] = fromRIS(
    'TY  - JOUR\nTI  - Identical\nDO  - 10.1000/a\nER  -\nTY  - JOUR\nTI  - Identical\nDO  - 10.1000/b\nER  -',
  ).results;
  assert.equal(duplicateIndex([existing as Entry]).find(other), undefined);
});
test('DataCite is used after a Crossref miss and directly for Zenodo deposits', async (t) => {
  const called: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    assert.equal(options.credentials, 'omit');
    assert.equal(options.referrerPolicy, 'no-referrer');
    assert.equal(options.redirect, 'error');
    called.push(url);
    if (url.startsWith('https://api.crossref.org/')) return new Response(null, { status: 404 });
    return Response.json({
      data: {
        attributes: {
          doi: url.split('/dois/')[1],
          titles: [{ title: 'Test metadata' }],
          creators: [{ name: 'A. Writer' }],
          types: { resourceTypeGeneral: 'Preprint' },
          publicationYear: 2025,
          publisher: 'Preprint server',
          descriptions: [{ description: '<p>Summary</p>', descriptionType: 'Abstract' }],
        },
      },
    });
  });
  const controller = new AbortController();
  const result = await lookupDOI('10.1000/article', controller.signal);
  assert.equal(result.summary, 'Summary');
  assert.equal(result.year, '2025');
  assert.equal(result.kind, 'Prépublication');
  assert.equal(result.authors, 'A. Writer');
  await lookupDOI('10.5281/zenodo.9999', controller.signal);
  controller.abort();
  await assert.rejects(lookupDOI('10.1000/cancel', controller.signal));
  assert.deepEqual(called, [
    'https://api.crossref.org/works/10.1000/article',
    'https://api.datacite.org/dois/10.1000/article',
    'https://api.datacite.org/dois/10.5281/zenodo.9999',
  ]);
});
test('Back off on service rate limits without sending requests to the other registry', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 429 }));
  await assert.rejects(lookupDOI('10.1000/throttled', new AbortController().signal), /429/);
  assert.equal(fetch.mock.callCount(), 1);
});

test('Deliver only the current study, even if an older result arrives after cancellation', () => {
  const base = {
    id: 'a',
    updated: 5,
    study: { ticket: '1', doi: '10.9999/demo', state: 'queued' },
  } as Entry;
  const fresh = { ...base, updated: 6, study: { ...base.study!, state: 'ready' as const } };
  assert.equal(delivered(base, fresh), true);
  assert.equal(delivered({ ...base, study: undefined }, fresh), false);
  assert.equal(delivered(base, { ...fresh, study: { ...fresh.study, ticket: '2' } }), false);
  assert.equal(delivered(base, { ...fresh, study: { ...fresh.study, doi: '10.9999/other' } }), false);
  assert.equal(delivered(base, { ...fresh, updated: 4 }), false);
});
test('Autosave may merge a note after an asynchronous delivery, never over a competing edit', () => {
  const base = {
    id: 'a',
    updated: 5,
    notes: 'draft',
    study: { ticket: '1', doi: '10.9999/demo', state: 'queued' },
  } as Entry;
  const next = { ...base, notes: 'new paragraph' };
  const fresh = {
    ...base,
    updated: 6,
    study: { ...base.study!, state: 'ready' as const },
    body: 'study',
  };
  assert.deepEqual(mergeNote(base, next, fresh), { ...fresh, notes: 'new paragraph' });
  assert.equal(mergeNote(base, next, { ...fresh, notes: 'edited elsewhere' }), undefined);
  assert.equal(mergeNote(base, { ...next, body: 'manual' }, fresh), undefined);
  assert.equal(mergeNote(base, next, { ...fresh, archived: true }), undefined);
});
