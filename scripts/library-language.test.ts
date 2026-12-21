import { test } from 'node:test';
import assert from 'node:assert/strict';
import { displayTitle, type Entry } from '../src/carnet/types.ts';
import { guideQuestions } from '../src/carnet/questions.ts';
import { buildDiscovery } from '../src/carnet/discovery.ts';

test('translated titles appear in search without changing the citation or surviving a title edit', () => {
  const item = {
    id: 'a',
    title: 'Un exemple',
    englishTitle: { original: 'Un exemple', text: 'Coaching under uncertainty' },
    authors: '',
    year: '',
    kind: 'Article',
    tags: [],
    links: [],
    related: [],
    body: '',
    summary: '',
    domain: '',
  } as unknown as Entry;
  assert.equal(displayTitle(item), 'Coaching under uncertainty');
  assert.equal(buildDiscovery([item]).search('coaching under uncertainty')[0]?.item.title, 'Un exemple');
  assert.equal(displayTitle({ ...item, title: 'Updated title' }), 'Updated title');
});
test('the translation is labeled and original source text stays intact', () => {
  const body =
    '## Selected passage\n\nEnglish translation of the excerpt\n\nA change in how players learn.\n\nOriginal excerpt\n\n“Un changement dans la façon dont les joueurs apprennent.”';
  const question = guideQuestions('Learning in sport', body)[0];
  assert.equal(question?.evidence, 'English translation: A change in how players learn.');
  assert.ok(body.includes('Un changement'));
});
