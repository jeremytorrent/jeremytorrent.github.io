import type { Entry, Study } from './types';

export function studyLabel(study: Study) {
  if (study.state === 'queued') return 'En préparation';
  if (study.state === 'limited') return 'Analyse indisponible';
  switch (study.engine) {
    case 'openai':
      return 'Analyse OpenAI';
    case 'chatgpt':
      return 'Analyse ChatGPT';
    case 'gemini':
      return 'Analyse Gemini';
    case 'extract':
    case 'fallback':
      return 'Guide de lecture';
    default:
      return 'Fiche détaillée';
  }
}

// A result has to match the request that is still open on this exact entry.
export function delivered(prior: Entry, current: Entry) {
  if (prior.id !== current.id || current.updated <= prior.updated) return false;
  const study =
    prior.study?.state === 'queued' &&
    (current.study?.state === 'ready' || current.study?.state === 'limited') &&
    prior.study.ticket === current.study.ticket &&
    prior.study.doi === current.study.doi;
  return (
    study ||
    (!!prior.chatRequest &&
      !current.chatRequest &&
      current.chatAnalysis?.state === 'ready' &&
      prior.chatRequest.ticket === current.chatAnalysis.ticket &&
      prior.chatRequest.doi === current.chatAnalysis.doi)
  );
}

// Never replace a changed note. A completed background study may have changed
// the revision number between opening the notebook and its first autosave.
export function mergeNote(prior: Entry, proposed: Entry, current: Entry): Entry | undefined {
  if (
    !delivered(prior, current) ||
    prior.notes !== current.notes ||
    prior.notes === proposed.notes ||
    current.archived ||
    JSON.stringify({ ...proposed, notes: prior.notes }) !== JSON.stringify(prior)
  )
    return;
  return { ...current, notes: proposed.notes };
}
