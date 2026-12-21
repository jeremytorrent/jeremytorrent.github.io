import assert from 'node:assert/strict';
import { test } from 'node:test';
import { questionsFor, isLegacyQuestion, guideQuestions } from '../src/carnet/questions.ts';
import type { Entry, Study } from '../src/carnet/types.ts';

const doi = '10.5555/test';
const study: Study = { state: 'ready', doi, ticket: 'abc', engine: 'extract', basis: 'abstract' };
const quote = 'Relatively older players had higher selection rates at entry to the academy.';
const guide =
  '## Résultats ou interprétation\n\nExtrait en langue originale\n\n« ' +
  quote +
  ' »\n\n## Méthodes mentionnées\n\n**Suivi longitudinal**\n\nPrécaution.';
const article = {
  id: 'article',
  kind: 'Article',
  title: 'Relative age effects in soccer academies',
  domain: 'Âge relatif et maturation',
  tags: ['Centres de formation', 'Âge relatif'],
  study,
  question:
    'Quel terme manque dans ce passage de « Relative age effects » ?\n\n« ____ players had higher selection rates. »',
  answer: 'Le terme employé dans la source est « older ».',
  links: [{ label: 'DOI', url: 'https://doi.org/10.5555/test' }],
  body: guide,
} as Entry;

test('extractive cards become comprehension, real-life and critique questions without changing the stored card', () => {
  const source = structuredClone(article);
  const exercises = questionsFor(source);
  assert.deepEqual(
    exercises.map((q) => q.kind),
    ['Compréhension', 'Mise en situation', 'Esprit critique'],
  );
  assert.equal(exercises[0]?.evidence, '« ' + quote + ' »');
  assert.match(exercises[1]!.answer, /candidats|licenciés/);
  assert.match(exercises[2]!.answer, /sortants/);
  assert.doesNotMatch(JSON.stringify(exercises), /____|terme manque|terme employé/);
  assert.deepEqual(source, article);
  assert.equal(questionsFor(source), exercises);
});

test('replaces head counts and context-free prompts in secondary studies as well', () => {
  const question =
    'Quels effectifs le document « Athletes » mentionne-t-il ? Que compte-t-on exactement ?';
  assert.ok(isLegacyQuestion(question));
  assert.ok(
    isLegacyQuestion(
      'Quelle démarche est mentionnée dans « Test » et quelle précaution appelle-t-elle ?',
    ),
  );
  assert.ok(
    isLegacyQuestion('Quelle comparaison permettrait de situer une sélection liée à l’âge relatif ?'),
  );
  assert.ok(
    isLegacyQuestion(
      'Pourquoi le bilan ne permet-il pas de classer toutes les joueuses dans cet exercice ?',
    ),
  );
  const card = {
    ...article,
    question: '',
    answer: '',
    body: '',
    study: { ...study, engine: 'fallback' as const, body: guide, question, answer: '105 joueurs' },
  };
  assert.equal(questionsFor(card).length, 3);
  assert.doesNotMatch(JSON.stringify(questionsFor(card)), /105 joueurs|Quels effectifs/);
});

test('handwritten and ChatGPT questions take precedence over supplemental material', () => {
  const own = {
    question: 'Pourquoi vérifier le vivier de candidats ?',
    answer: 'Pour comparer les taux de passage.',
  };
  const chat = {
    ...study,
    engine: 'chatgpt' as const,
    question: 'Quelle explication rivale ?',
    answer: 'La maturation biologique.',
  };
  const card = { ...article, ...own, chatAnalysis: chat };
  const qs = questionsFor(card);
  assert.equal(qs[0]?.question, own.question);
  assert.equal(qs[1]?.answer, chat.answer);
  assert.equal(qs.length, 3);
  assert.equal(
    questionsFor({ ...card, chatAnalysis: { ...chat, doi: '10.1111/old' } }).some(
      (q) => q.answer === chat.answer,
    ),
    false,
  );
  const model = {
    ...card,
    study: { ...study, engine: 'openai' as const, ...own },
    chatAnalysis: undefined,
  };
  assert.equal(questionsFor(model).length, 1);
  assert.equal(
    questionsFor({ ...card, title: 'Updated', question: 'Comment comparer les candidats ?' })[0]
      ?.question,
    'Comment comparer les candidats ?',
  );
});

test('a server-generated question and its locally regenerated versions do not duplicate', () => {
  const [first] = guideQuestions(article.title, guide, article.domain, article.tags);
  assert.ok(first);
  const qs = questionsFor({ ...article, question: first.question, answer: first.answer });
  assert.equal(qs.length, 3);
  assert.deepEqual(qs[0], first);
  assert.equal(new Set(qs.map((q) => q.question)).size, qs.length);
});

test('method and topic selection ignore fictitious examples and appended notices', () => {
  const appendix =
    '\n## Exemple fictif pour la révision\n\n**Entretiens**\n\nNCAA transfer portal.\n## Notice d’origine\n\nRelative age.';
  const text =
    'Extrait en langue originale\n\n« Both measures were positively associated with confidence. »';
  const one = guideQuestions('An unfamiliar title', text + appendix);
  assert.equal(one.length, 1);
  assert.match(one[0]!.answer, /cause commune/);
  assert.equal(guideQuestions('NCAA transfer portal', text)[1]?.kind, 'Mise en situation');
  assert.match(guideQuestions('NCAA transfer portal', text)[1]!.answer, /vacant/);
  assert.match(
    guideQuestions(
      'Aucune différence',
      text.replace('positively associated with confidence', 'not significantly different'),
    )[0]!.answer,
    /équivalence/,
  );
  assert.deepEqual(
    questionsFor({ ...article, study: undefined, question: '', body: '', answer: '' }),
    [],
  );
  assert.deepEqual(
    questionsFor({ ...article, study: { ...study, state: 'limited' }, question: '', answer: '' }),
    [],
  );
});

test('keeps a hand-edited answer and supports an imported abstract without an API request', () => {
  const [first] = guideQuestions(article.title, guide, article.domain, article.tags);
  assert.ok(first);
  const edited = questionsFor({ ...article, question: first.question, answer: 'Ma propre réponse.' });
  assert.equal(edited[0]?.answer, 'Ma propre réponse.');
  assert.equal(edited.filter((q) => q.question === first.question).length, 1);
  const raw = {
    ...article,
    body: '',
    question: '',
    answer: '',
    study: undefined,
    summary: 'This study examines selection in youth football academies. ' + quote,
    notes: 'PERSONAL PRIVATE NOTES',
  };
  const fromAbstract = questionsFor(raw);
  assert.equal(fromAbstract[0]?.evidence, '« ' + quote + ' »');
  assert.doesNotMatch(JSON.stringify(fromAbstract), /PERSONAL PRIVATE NOTES/);
  assert.deepEqual(
    questionsFor({ ...raw, summary: '', body: 'Journal of Sport Research, 2026, 35–72' }),
    [],
  );
});
