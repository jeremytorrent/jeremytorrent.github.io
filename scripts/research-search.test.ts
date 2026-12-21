import assert from 'node:assert/strict';
import { test } from 'node:test';
import { searchCrossref } from '../src/carnet/references.ts';

const work = {
  DOI: '10.1234/ABC',
  title: ['<i>Sports</i> &amp; governance'],
  author: [{ given: 'A.', family: 'Jones' }, { name: 'The Example Group' }],
  issued: { 'date-parts': [[2024, 8]] },
  type: 'journal-article',
  'container-title': ['Test Journal'],
  volume: '5',
  issue: '2',
  page: '10-14',
};
const reply = (items: unknown[]) => Response.json({ message: { items } });

test('Crossref receives only the approved query, with a fixed origin and no credentials', async (t) => {
  const question = 'Fédérations & gouvernance ? #test + rôle';
  const controller = new AbortController();
  const mock = t.mock.method(globalThis, 'fetch', async (input: unknown, init?: RequestInit) => {
    const url = new URL(String(input));
    assert.equal(url.origin + url.pathname, 'https://api.crossref.org/works');
    assert.equal(url.hash, '');
    assert.equal(url.searchParams.get('query.bibliographic'), question);
    assert.equal(url.searchParams.get('filter'), 'type:journal-article');
    assert.equal(url.searchParams.get('rows'), '30');
    assert.deepEqual([...url.searchParams.keys()].sort(), [
      'filter',
      'query.bibliographic',
      'rows',
      'select',
    ]);
    assert.equal(init?.credentials, 'omit');
    assert.equal(init?.redirect, 'error');
    assert.equal(init?.referrerPolicy, 'no-referrer');
    assert.equal(init?.cache, 'no-store');
    assert.equal(init?.body, undefined);
    assert.equal(init?.signal, controller.signal);
    return reply([work]);
  });
  const found = await searchCrossref('  ' + question + '  ', controller.signal);
  assert.equal(mock.mock.callCount(), 1);
  assert.equal(found.length, 1);
  assert.equal(found[0]?.title, 'Sports & governance');
  assert.equal(found[0]?.year, '2024');
  assert.equal(found[0]?.authors, 'A. Jones · The Example Group');
  assert.equal(found[0]?.body, 'Test Journal, 5(2), 10-14');
  assert.deepEqual(found[0]?.links, [{ url: 'https://doi.org/10.1234/abc', label: '10.1234/abc' }]);
});

test('blank and overlong queries never leave the browser', async (t) => {
  const mock = t.mock.method(globalThis, 'fetch', async () => reply([]));
  const signal = new AbortController().signal;
  await assert.rejects(searchCrossref('  ', signal), /500/);
  await assert.rejects(searchCrossref('a'.repeat(501), signal), /500/);
  assert.equal(mock.mock.callCount(), 0);
  assert.deepEqual(await searchCrossref('a'.repeat(500), signal), []);
});

test('deduplicates DOI, skips unusable records, caps the batch at 30 raw hits and retains source order', async (t) => {
  const records = [
    null,
    { DOI: 'https://private.example', title: ['Ignore'] },
    { DOI: '10.1234/missing', title: [] },
    { DOI: '10.1234/blank', title: [' '] },
    { ...work, author: 'bad data' },
    work,
    { ...work, DOI: 'https://doi.org/10.1234/abc', title: ['Duplicate'] },
    ...Array.from({ length: 35 }, (_, i) => ({ ...work, DOI: '10.1234/' + i })),
  ];
  t.mock.method(globalThis, 'fetch', async () => reply(records));
  const found = await searchCrossref('article', new AbortController().signal);
  assert.equal(found.length, 24);
  assert.equal(found[0]?.title, 'Sports & governance');
  assert.equal(found.at(-1)?.links[0]?.label, '10.1234/22');
});

test('propagates failures and cancellation instead of presenting a misleading empty list', async (t) => {
  const controller = new AbortController();
  let n = 0;
  t.mock.method(globalThis, 'fetch', async (_input: unknown, init?: RequestInit) => {
    init?.signal?.throwIfAborted();
    return n++ === 0 ? new Response(null, { status: 429 }) : Response.json({ message: {} });
  });
  await assert.rejects(searchCrossref('research', controller.signal), /indisponible/);
  await assert.rejects(searchCrossref('research', controller.signal), /incomplète/);
  controller.abort();
  await assert.rejects(searchCrossref('research', controller.signal), { name: 'AbortError' });
});
