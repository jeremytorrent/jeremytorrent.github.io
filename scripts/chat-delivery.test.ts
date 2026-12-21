import assert from 'node:assert/strict';
import { test } from 'node:test';
import { delivered, mergeNote, studyLabel } from '../src/carnet/study.ts';
import type { Entry, Study } from '../src/carnet/types.ts';

const doi = '10.1234/example';
const chatRequest = { doi, ticket: 'chat-ticket' };
const chatAnalysis: Study = { ...chatRequest, engine: 'chatgpt', state: 'ready' };
const queued: Study = { doi, ticket: 'study-ticket', state: 'queued' };
const study: Study = { ...queued, engine: 'openai', state: 'ready' };
const entry = {
  id: 'entry',
  updated: 1,
  notes: 'first note',
  archived: false,
  chatRequest,
} as Entry;
const chatDone = { ...entry, updated: 2, chatRequest: undefined, chatAnalysis };

test('a chat request can finish independently, before or after an automated study', () => {
  assert.equal(delivered(entry, chatDone), true);
  const both = { ...entry, study: queued };
  const studyFirst = { ...entry, updated: 2, study };
  const chatFirst = { ...chatDone, study: queued };
  const allDone = { ...chatDone, updated: 3, study };
  for (const intermediate of [studyFirst, chatFirst]) {
    assert.equal(delivered(both, intermediate), true);
    assert.equal(delivered(intermediate, allDone), true);
    assert.equal(delivered(allDone, intermediate), false);
  }
  assert.equal(delivered(both, allDone), true);
  assert.equal(delivered(both, { ...studyFirst, study: { ...queued, state: 'limited' } }), true);
});

test('cancelled, mismatched, duplicate and unfinished chat deliveries are ignored', () => {
  assert.equal(delivered({ ...entry, chatRequest: undefined }, chatDone), false);
  assert.equal(delivered(entry, { ...chatDone, id: 'other' }), false);
  assert.equal(delivered(entry, { ...chatDone, updated: entry.updated }), false);
  assert.equal(delivered(entry, { ...chatDone, chatRequest }), false);
  for (const change of [{ ticket: 'stale' }, { doi: '10.1234/other' }, { state: 'queued' as const }]) {
    assert.equal(delivered(entry, { ...chatDone, chatAnalysis: { ...chatAnalysis, ...change } }), false);
  }
});

test('only a note-only change can be rebased on a matching delivery', () => {
  const edit = { ...entry, notes: 'new note' };
  assert.deepEqual(mergeNote(entry, edit, chatDone), { ...chatDone, notes: edit.notes });
  const both = { ...entry, study: queued };
  const allDone = { ...chatDone, updated: 3, study, domain: 'Sport' };
  const proposed = { ...both, notes: edit.notes };
  const expected = { ...allDone, notes: edit.notes };
  assert.deepEqual(mergeNote(both, proposed, allDone), expected);
  const first = { ...chatDone, study: queued };
  const rebased = mergeNote(both, proposed, first);
  assert.ok(rebased);
  assert.deepEqual(mergeNote(first, rebased, allDone), expected);
  assert.equal(mergeNote(entry, edit, { ...chatDone, notes: 'other edit' }), undefined);
  assert.equal(mergeNote(entry, edit, { ...chatDone, archived: true }), undefined);
  assert.equal(mergeNote(entry, { ...edit, favorite: true }, chatDone), undefined);
});

test('the displayed provider is distinct from guides and unavailable results', () => {
  assert.equal(studyLabel(study), 'Analyse OpenAI');
  assert.equal(studyLabel(chatAnalysis), 'Analyse ChatGPT');
  assert.equal(studyLabel({ ...study, engine: 'extract' }), 'Guide de lecture');
  assert.equal(studyLabel({ ...study, engine: 'fallback' }), 'Guide de lecture');
  assert.equal(studyLabel({ ...study, state: 'limited' }), 'Analyse indisponible');
});
