interface ReviewSummary {
  visibility: string;
  'reviewer-role': string;
  'review-group-id'?: string;
}

export interface ReviewRecord {
  group: { 'peer-review-group': { 'peer-review-summary': ReviewSummary[] }[] }[];
}

export function reviewerCounts(record: ReviewRecord): Map<string, number> {
  const counts = new Map<string, number>();
  // Each inner group is one review and may contain claims from several depositors.
  for (const group of record.group) {
    for (const review of group['peer-review-group']) {
      const summary = review['peer-review-summary'].find((claim) =>
        claim.visibility.toLowerCase() === 'public' && claim['reviewer-role'].toLowerCase() === 'reviewer');
      if (!summary) continue;
      const id = summary['review-group-id']?.trim().toLowerCase() || 'unspecified';
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return counts;
}
