// Migration 006: step 3, part 4. "Assigned comments" lists comments that
// @mention you; marking one done records it here.
export default {
  version: 6,
  name: 'mentions_resolved',
  sql: `
ALTER TABLE mentions ADD COLUMN resolved_at TEXT;
CREATE INDEX idx_mentions_open ON mentions(user_id, resolved_at);
`
};
