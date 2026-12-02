import assert from 'node:assert/strict';
import test from 'node:test';
import { reviewerCounts } from './peer-review-groups.ts';

test('counts a public reviewer contribution once across duplicate claims, excluding other roles', () => {
  const reviewer = { visibility: 'public', 'reviewer-role': 'reviewer', 'review-group-id': 'ISSN:1470-1243' };
  const editor = { ...reviewer, 'reviewer-role': 'editor' };
  const privateClaim = { ...reviewer, visibility: 'limited' };
  const group = [{ 'peer-review-group': [
    { 'peer-review-summary': [editor, reviewer, reviewer] },
    { 'peer-review-summary': [reviewer] },
    { 'peer-review-summary': [editor, privateClaim] },
    { 'peer-review-summary': [{ ...reviewer, 'review-group-id': '' }] },
  ] }];
  assert.deepEqual([...reviewerCounts({ group })], [['issn:1470-1243', 2], ['unspecified', 1]]);
  assert.equal(reviewerCounts({ group: [] }).size, 0);
});
