import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildDiscovery } from '../src/carnet/discovery.ts';
import type { Entry } from '../src/carnet/types.ts';

const article = (id: string, title: string, extra: Partial<Entry> = {}): Entry => ({
  id,
  title,
  kind: 'Article',
  authors: '',
  year: '',
  domain: '',
  tags: [],
  links: [],
  files: [],
  favorite: false,
  archived: false,
  notes: '',
  question: '',
  answer: '',
  summary: '',
  body: '',
  created: 1,
  updated: 1,
  related: [],
  ...extra,
});

test('ranks the problem before generic sports terms in either language', () => {
  const index = buildDiscovery([
    article('0', 'Football players in sport teams'),
    article(
      '1',
      'How coaches allocate developmental opportunities in college athletics under uncertainty',
    ),
    article('2', 'Youth athlete selection under uncertainty'),
    article('3', 'Les opportunités de développement dans le monde du travail'),
    article('4', 'Relative age effects in youth soccer selection'),
    article('5', 'Organisation et culture', { summary: 'La décision est incertaine.' }),
  ]);
  const matches = index.search(
    'Comment les entraîneurs universitaires attribuent-ils des opportunités de développement sous incertitude aux athlètes ?',
  );
  assert.equal(matches[0]?.item.id, '1');
  assert.ok(matches[0]?.reasons.includes('Opportunités de développement'));
  assert.ok(!matches.some((m) => m.item.id === '0'));
  assert.equal(
    index.search('Comment l’âge relatif influence-t-il la sélection des jeunes footballeurs ?')[0]?.item
      .id,
    '4',
  );
  assert.equal(index.search('RAE')[0]?.item.id, '4');
  assert.equal(index.search('sport universitaire')[0]?.item.id, '1');
  assert.ok(index.search('development opportunities').some((m) => m.item.id === '3'));
  assert.deepEqual(index.search('qui ? les ? et comment ?'), []);
  assert.deepEqual(index.search(''), []);
  assert.deepEqual(index.search('chessboard'), []);
});

test('combines title, keywords, source excerpts and verified metadata without indexing private notes or teaching examples', () => {
  const index = buildDiscovery([
    article('1', 'The organization', { tags: ['Organizational learning'] }),
    article('2', 'Brief account', {
      body: '## Résultats ou interprétation\n\n« A learning trap was observed among the staff in the transfer portal. »\n\n## Exemple fictif pour la révision\n\nLa direction estime que le basket est trop cher.\n\n## Piste de recherche à tester\n\nCollision',
    }),
    article('3', 'Random topic', {
      notes: 'Transfer portal',
      question: 'Transfer portal',
      answer: 'Transfer portal',
    }),
    article('4', 'Outside', { archived: true, tags: ['Transfer portal'] }),
    article('5', 'Commentary', {
      summary: 'The findings document the different policies in the transfer portal.',
    }),
  ]);
  assert.deepEqual(
    index.search('apprentissage organisationnel').map((m) => m.item.id),
    ['1'],
  );
  assert.deepEqual(
    index
      .search('portail des transferts')
      .map((m) => m.item.id)
      .sort(),
    ['2', '5'],
  );
  assert.deepEqual(index.search('basketball'), []);
  assert.deepEqual(index.search('collision'), []);
});

test('matches author names, publication years and DOI across duplicate references', () => {
  const links = [{ url: 'https://doi.org/10.1234/EXAMPLE', label: 'DOI' }];
  const entry = article('1', 'A hot stove', { authors: 'Denrell, J. · March, J.', year: '2001', links });
  const index = buildDiscovery([
    entry,
    { ...entry, id: '2' },
    article('3', 'An independent article', { year: '2001' }),
  ]);
  assert.deepEqual(
    index.search('Denrell March 2001').map((m) => m.item.id),
    ['1'],
  );
  assert.deepEqual(
    index.search('10.1234/example').map((m) => m.item.id),
    ['1'],
  );
  assert.deepEqual(index.search('https://doi.org/10.1234/example')[0]?.reasons, ['DOI exact']);
  assert.equal(index.search('2001').length, 2);
  assert.equal(index.search('2001', 1).length, 1);
  assert.equal(index.search('2001', 0).length, 0);
  assert.deepEqual(index.neighbors('1'), []);
});

test('prioritizes manual links in both directions and distinguishes similarity from shared domain', () => {
  const index = buildDiscovery([
    article('1', 'The relative age effect in football', {
      domain: 'Sport',
      related: ['1', '4', 'absent'],
    }),
    article('2', 'L’âge relatif dans les équipes sportives'),
    article('3', 'Football teams', { domain: 'Sport' }),
    article('4', 'An unrelated subject', { related: ['1'] }),
    article('5', 'An unrelated topic', { related: ['1'], archived: true }),
  ]);
  assert.deepEqual(
    index.neighbors('1').map((m) => m.item.id),
    ['4', '2'],
  );
  assert.equal(index.neighbors('1', 1)[0]?.manual, true);
  assert.ok(index.neighbors('1')[1]?.reasons.includes('Âge relatif'));
  assert.deepEqual(index.neighbors('4')[0]?.reasons, ['Lien manuel']);
  assert.equal(index.neighbors('4')[0]?.item.id, '1');
  assert.deepEqual(index.neighbors('absent'), []);
});

test('default and explicit limits hold for a large library and user edits are reflected', () => {
  const items = Array.from({ length: 1500 }, (_, i) =>
    article(String(i), 'Sport governance studies ' + i),
  );
  const index = buildDiscovery(items);
  assert.equal(index.search('gouvernance sportive').length, 50);
  assert.equal(index.search('gouvernance sportive', 2000).length, 1500);
  assert.equal(index.neighbors('0').length, 8);
  assert.equal(index.neighbors('0', 15).length, 15);
  const modified = buildDiscovery([{ ...items[0]!, title: 'The NCAA transfer portal' }]);
  assert.equal(modified.search('gouvernance sportive').length, 0);
  assert.equal(modified.search('NCAA').length, 1);
});

test('a saved bibliography stays on the map without ranking as evidence for its own question', () => {
  const index = buildDiscovery([
    article('source', 'Allocation of playing time'),
    article('list', 'Comment le temps de jeu est-il attribué ?', {
      kind: 'Bibliographie',
      related: ['source'],
    }),
    article('note', 'Le temps de jeu', { kind: 'Note' }),
  ]);
  assert.deepEqual(
    index.search('Comment le temps de jeu est-il attribué ?').map((m) => m.item.id),
    ['source'],
  );
  assert.equal(index.neighbors('source')[0]?.item.id, 'list');
  assert.equal(index.neighbors('source')[0]?.manual, true);
});
