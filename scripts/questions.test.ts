import assert from 'node:assert/strict';
import { test } from 'node:test';
import { questionsFor, isLegacyQuestion, guideQuestions } from '../src/carnet/questions.ts';
import type { Entry, Study } from '../src/carnet/types.ts';

const doi = '10.5555/test';
const study: Study = { state: 'ready', doi, ticket: 'abc', engine: 'extract', basis: 'abstract' };
const quote = 'Relatively older players had higher selection rates at entry to the academy.';
const guide =
  '## Results or interpretation\n\nOriginal excerpt\n\n“' +
  quote +
  '”\n\n## Methods mentioned\n\n**Longitudinal study**\n\nConsider attrition.';
const article = {
  id: 'article',
  kind: 'Article',
  title: 'Relative age effects in soccer academies',
  domain: 'Relative age and maturation',
  tags: ['Youth academies', 'Relative age'],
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
    ['Comprehension', 'Application', 'Critical thinking'],
  );
  assert.equal(exercises[0]?.evidence, '“' + quote + '”');
  assert.match(exercises[1]!.answer, /applicants|eligible players/);
  assert.match(exercises[2]!.answer, /those who left/);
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
    isLegacyQuestion(
      'Quelle comparaison permettrait de situer une sélection liée à l’âge relatif ?',
    ),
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
    study: { ...study, engine: 'fallback' as const, body: guide, question, answer: '105 players' },
  };
  assert.equal(questionsFor(card).length, 3);
  assert.doesNotMatch(JSON.stringify(questionsFor(card)), /105 players|Quels effectifs/);
});

test('handwritten and ChatGPT questions take precedence over supplemental material', () => {
  const own = {
    question: 'Why check the full applicant pool?',
    answer: 'To compare advancement rates.',
  };
  const chat = {
    ...study,
    engine: 'chatgpt' as const,
    question: 'What else might explain the difference?',
    answer: 'Biological maturity.',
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
    questionsFor({ ...card, title: 'Updated', question: 'How can we compare applicants?' })[0]
      ?.question,
    'How can we compare applicants?',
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
    '\n## Hypothetical example\n\n**Interviews**\n\nNCAA transfer portal.\n## Original reference\n\nRelative age.';
  const text = 'Original excerpt\n\n“Both measures were positively associated with confidence.”';
  const one = guideQuestions('An unfamiliar title', text + appendix);
  assert.equal(one.length, 1);
  assert.match(one[0]!.answer, /common cause/);
  assert.equal(guideQuestions('NCAA transfer portal', text)[1]?.kind, 'Application');
  assert.match(guideQuestions('NCAA transfer portal', text)[1]!.answer, /open positions/);
  assert.match(
    guideQuestions(
      'No difference',
      text.replace('positively associated with confidence', 'not significantly different'),
    )[0]!.answer,
    /equivalence/,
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
  const edited = questionsFor({ ...article, question: first.question, answer: 'My own answer.' });
  assert.equal(edited[0]?.answer, 'My own answer.');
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
  assert.equal(fromAbstract[0]?.evidence, '“' + quote + '”');
  assert.doesNotMatch(JSON.stringify(fromAbstract), /PERSONAL PRIVATE NOTES/);
  assert.deepEqual(
    questionsFor({ ...raw, summary: '', body: 'Journal of Sport Research, 2026, 35–72' }),
    [],
  );
});

test('French guide pairs use English exercises while preserving manual edits and the original quote', () => {
  const question =
    'Quelle étape du parcours sportif l’extrait décrit-il ? Que manque-t-il pour passer d’un écart entre mois de naissance à une explication de cet écart ?';
  const answer =
    'Situe le groupe observé dans le parcours. La répartition des naissances parmi les retenus peut dépendre des candidatures, du tri à l’entrée ou des abandons. Il faudrait observer le passage entre deux étapes pour déterminer quand le déséquilibre apparaît.';
  const body =
    '## Résultats ou interprétation\n\nExtrait en langue originale\n\n« ' +
    quote +
    ' »\n\n## Méthodes mentionnées\n\n**Suivi longitudinal**\n\nPrécaution.\n\n## Exemple fictif pour la révision\n\n**Entretiens**\n\n## Notice d’origine\nNCAA transfer portal';
  const old = { ...article, body, question, answer };
  assert.equal(isLegacyQuestion(question, answer), true);
  assert.equal(isLegacyQuestion(question, 'I rewrote the answer.'), false);
  assert.deepEqual(questionsFor(old), questionsFor(article));
  assert.deepEqual(
    questionsFor({ ...article, body: '', study: { ...study, question, answer, body } }),
    questionsFor(article),
  );
  assert.equal(
    questionsFor({ ...old, answer: 'My own notes on selection.' })[0]?.answer,
    'My own notes on selection.',
  );
  assert.equal(
    questionsFor({ ...old, question: question + ' Discuss.' })[0]?.question,
    question + ' Discuss.',
  );
  assert.equal(questionsFor(old)[0]?.evidence, '“' + quote + '”');
  assert.equal(questionsFor({ ...old, study: undefined })[0]?.kind, 'Comprehension');
  assert.equal(questionsFor({ ...article, study: undefined })[0]?.kind, 'Comprehension');
});

test('both languages support abstract headings, and imported notes stay out of excerpts', () => {
  const summary = 'This study examines selection in youth football academies. ' + quote;
  for (const heading of ['Full abstract', 'Résumé intégral']) {
    const entry = {
      ...article,
      study: undefined,
      summary: '',
      question: '',
      answer: '',
      body:
        '## ' +
        heading +
        '\n\n' +
        summary +
        '\n\n## Original reference\n\nPrivate notes on injury rates and participation.',
    };
    assert.equal(questionsFor(entry)[0]?.evidence, '“' + quote + '”');
    assert.doesNotMatch(JSON.stringify(questionsFor(entry)), /Private notes/);
  }
  assert.ok(isLegacyQuestion('What term is missing from this passage?'));
  assert.ok(isLegacyQuestion('Which word is missing in the excerpt?'));
});

test('method headings from English and French guides yield the same exercises', () => {
  const methods = [
    ['Meta-analysis', 'Méta-analyse'],
    ['Literature review', 'Revue de littérature'],
    ['Randomized trial', 'Essai randomisé'],
    ['Interviews', 'Entretiens'],
    ['Cross-sectional study', 'Étude transversale'],
    ['Longitudinal study', 'Suivi longitudinal'],
    ['Survey', 'Enquête'],
    ['Case study', 'Étude de cas'],
    ['Theoretical framework', 'Cadre théorique'],
  ] as const;
  for (const [en, fr] of methods) {
    const english = guideQuestions('Study', '## Methods mentioned\n\n**' + en + '**');
    const french = guideQuestions('Study', '## Méthodes mentionnées\n\n**' + fr + '**');
    assert.equal(english[0]?.kind, 'Critical thinking', en);
    assert.deepEqual(english, french, en);
  }
});

test('personal questions and model analyses have English source labels', () => {
  const own = { question: 'Which athletes were excluded?', answer: 'Those no longer competing.' };
  assert.equal(questionsFor({ ...article, ...own })[0]?.kind, 'Card question');
  for (const [engine, label] of [
    ['openai', 'OpenAI'],
    ['gemini', 'Gemini'],
    ['chatgpt', 'ChatGPT'],
  ] as const) {
    assert.equal(
      questionsFor({ ...article, ...own, study: { ...study, engine } })[0]?.kind,
      label + ' analysis',
    );
  }
});
