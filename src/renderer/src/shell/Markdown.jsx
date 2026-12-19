// A small Markdown renderer for docs. It builds React elements (never raw
// HTML), so nothing typed into a doc can run as code.
// Supports: # headings, paragraphs, **bold**, *italic*, `code`, [links](https://…),
// - and 1. lists, - [ ] task items, > quotes, ``` code blocks and --- rules.
import { Fragment } from 'react';
import { Link } from '@carbon/react';

function inline(text, key = 'i') {
  const out = [];
  const re = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|_[^_\s][^_]*_|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;
  let last = 0;
  let m;
  let n = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    const k = `${key}-${n++}`;
    if (t.startsWith('**')) out.push(<strong key={k}>{inline(t.slice(2, -2), k)}</strong>);
    else if (t.startsWith('`')) out.push(<code key={k} className="granite-md__code">{t.slice(1, -1)}</code>);
    else if (t.startsWith('[')) {
      const [, label, href] = t.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
      out.push(
        /^https:\/\//i.test(href) ? (
          <Link key={k} href={href} target="_blank" rel="noreferrer">
            {label}
          </Link>
        ) : (
          <Fragment key={k}>{label}</Fragment>
        )
      );
    } else out.push(<em key={k}>{inline(t.slice(1, -1), k)}</em>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function renderMarkdown(source) {
  const lines = String(source ?? '').replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let i = 0;
  let key = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    if (line.startsWith('```')) {
      const code = [];
      i++;
      while (i < lines.length && !lines[i].startsWith('```')) code.push(lines[i++]);
      i++;
      blocks.push(
        <pre key={key++} className="granite-md__pre">
          <code>{code.join('\n')}</code>
        </pre>
      );
      continue;
    }
    const h = line.match(/^(#{1,3})\s+(.*)$/);
    if (h) {
      const Tag = `h${h[1].length + 1}`;
      blocks.push(
        <Tag key={key++} className={`granite-md__h${h[1].length}`}>
          {inline(h[2])}
        </Tag>
      );
      i++;
      continue;
    }
    if (/^(-{3,}|\*{3,})\s*$/.test(line)) {
      blocks.push(<hr key={key++} className="granite-md__hr" />);
      i++;
      continue;
    }
    if (line.startsWith('>')) {
      const quote = [];
      while (i < lines.length && lines[i].startsWith('>')) quote.push(lines[i++].replace(/^>\s?/, ''));
      blocks.push(
        <blockquote key={key++} className="granite-md__quote">
          {inline(quote.join(' '))}
        </blockquote>
      );
      continue;
    }
    if (/^\s*([-*])\s+/.test(line) || /^\s*\d+[.)]\s+/.test(line)) {
      const ordered = /^\s*\d+[.)]\s+/.test(line);
      const items = [];
      while (i < lines.length && (ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-*]\s+/).test(lines[i])) {
        items.push(lines[i].replace(ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-*]\s+/, ''));
        i++;
      }
      const List = ordered ? 'ol' : 'ul';
      blocks.push(
        <List key={key++} className={ordered ? 'granite-md__ol' : 'granite-md__ul'}>
          {items.map((it, j) => {
            const task = it.match(/^\[([ xX])\]\s+(.*)$/);
            return task ? (
              <li key={j} className="granite-md__task">
                <span aria-hidden="true">{task[1] === ' ' ? '☐' : '☑'}</span> <span className="cds--visually-hidden">{task[1] === ' ' ? 'Not done:' : 'Done:'}</span>
                {inline(task[2], `t${j}`)}
              </li>
            ) : (
              <li key={j}>{inline(it, `l${j}`)}</li>
            );
          })}
        </List>
      );
      continue;
    }
    const para = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,3}\s|```|>|\s*[-*]\s+|\s*\d+[.)]\s+|-{3,}\s*$)/.test(lines[i])
    ) {
      para.push(lines[i++]);
    }
    if (!para.length) {
      para.push(lines[i++]);
    }
    blocks.push(
      <p key={key++} className="granite-md__p">
        {inline(para.join(' '))}
      </p>
    );
  }
  return blocks;
}

export default function Markdown({ source }) {
  const blocks = renderMarkdown(source);
  return <div className="granite-md">{blocks.length ? blocks : <p className="granite-muted">This page is empty.</p>}</div>;
}
