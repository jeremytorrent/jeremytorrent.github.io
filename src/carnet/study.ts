import type { Entry } from './types';

// A result has to match the request that is still open on this exact entry.
export function delivered(prior: Entry, current: Entry) {
  return (
    prior.id === current.id &&
    current.updated > prior.updated &&
    prior.study?.state === 'queued' &&
    (current.study?.state === 'ready' || current.study?.state === 'limited') &&
    prior.study.ticket === current.study.ticket &&
    prior.study.doi === current.study.doi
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
