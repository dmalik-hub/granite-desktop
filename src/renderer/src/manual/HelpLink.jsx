// The "?" button on a page header: opens the matching manual topic.
// Carbon IconButton (ghost) with the Help icon; its tooltip names the topic.
import { IconButton } from '@carbon/react';
import { Help } from '@carbon/icons-react';
import { TOPICS } from './content.js';

export default function HelpLink({ topic, section, navigate, size = 'lg' }) {
  const t = TOPICS.find((x) => x.id === topic);
  if (!t) return null;
  const s = section ? t.sections.find((x) => x.id === section) : null;
  return (
    <IconButton
      kind="ghost"
      size={size}
      align="bottom-end"
      label={`Help: ${s?.title ?? t.title}`}
      onClick={() => navigate({ page: 'help', topic, section })}
    >
      <Help />
    </IconButton>
  );
}
