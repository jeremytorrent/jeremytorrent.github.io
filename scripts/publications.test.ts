import assert from 'node:assert/strict';
import test from 'node:test';
import { fromCrossref, hasAuthorOrcid, orcidDois } from './publication-sources.ts';
import { publicationList } from '../src/lib/publication.ts';
import type { CrossrefWork } from './publication-sources.ts';

const author = '0000-0003-3545-5788';
const record: CrossrefWork = {
  DOI: '10.5555/MixedCase',
  type: 'journal-article',
  title: ['An example article'],
  author: [
    { given: 'Anne', family: 'Example' },
    { given: 'Jeremy', family: 'Torrent', ORCID: `https://orcid.org/${author}` },
  ],
  'published-online': { 'date-parts': [[2026, 12, 15]] },
};

test('collects unique self DOIs and rejects related IDs', () => {
  const value = (doi: string, relation: string) => ({
    'external-id-type': 'DOI', 'external-id-value': doi, 'external-id-relationship': relation,
  });
  assert.deepEqual(orcidDois({ group: [{
    'external-ids': { 'external-id': [value('10.5555/MixedCase', 'self'), value('10.5555/unrelated', 'part-of')] },
    'work-summary': [{ 'external-ids': { 'external-id': [value('https://doi.org/10.5555/mixedcase', 'self')] } }],
  }] }), ['10.5555/mixedcase']);
});

test('uses ORCID for discovery, with author order and dates from the publisher', () => {
  assert.equal(hasAuthorOrcid(record, author), true);
  assert.equal(hasAuthorOrcid({ ...record, author: [{ given: 'Jeremy', family: 'Torrent' }] }, author), false);
  const early = fromCrossref(record)!;
  const assigned = fromCrossref({
    ...record,
    volume: '19',
    issue: '1',
    'published-print': { 'date-parts': [[2027, 1]] },
    page: '105-119',
  })!;
  assert.equal(early.advanceOnline, true);
  assert.equal(assigned.advanceOnline, undefined);
  assert.deepEqual(assigned.published, [2026, 12, 15]);
  assert.deepEqual(assigned.issued, [2027, 1]);
  assert.deepEqual(assigned.authors.map((entry) => entry.family), ['Example', 'Torrent']);
});

test('applies deliberate corrections and exclusions after DOI normalisation', () => {
  const work = fromCrossref(record)!;
  const config = { extraDois: [], exclude: [], corrections: {}, featured: [], manualWorks: [] };
  assert.equal(publicationList([work, work], config).length, 1);
  assert.equal(publicationList([work], {
    ...config, corrections: { 'DOI:10.5555/MixedCase': { articleNumber: 'e105' } },
  })[0].articleNumber, 'e105');
  assert.deepEqual(publicationList([work], {
    ...config, exclude: ['https://doi.org/10.5555/MixedCase'],
  }), []);
});
