import assert from 'node:assert/strict';
import test from 'node:test';
import { doiInput, doiKey, duplicateIndex, fromRIS } from '../src/carnet/references.ts';
import type { Entry } from '../src/carnet/types.ts';
test('Only DOI identifiers can be sent to Crossref, once per identifier', () => {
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
  assert.throws(() => doiInput(Array.from({ length: 26 }, (_, i) => '10.1000/item' + i).join('\n')));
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
