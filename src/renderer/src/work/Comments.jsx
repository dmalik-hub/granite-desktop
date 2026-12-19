import { useRef, useState } from 'react';
import { Button, OverflowMenu, OverflowMenuItem, TextArea } from '@carbon/react';
import { Send } from '@carbon/icons-react';
import Initials from '../shell/Initials.jsx';
import { timeAgo } from './format.js';
import { api } from '../api.js';

const MENTION_AT_CARET = /(^|[^\w.@-])@([\w.-]{0,32})$/;

/** Shows @username in a comment as a highlighted mention when the user exists. */
function CommentBody({ body, users }) {
  const known = new Set(users.map((u) => u.username.toLowerCase()));
  const parts = body.split(/(@[a-zA-Z0-9._-]{3,32})/g);
  return (
    <p className="granite-comment__body">
      {parts.map((p, i) =>
        p.startsWith('@') && known.has(p.slice(1).replace(/[.]+$/, '').toLowerCase()) ? (
          <span key={i} className="granite-mention">
            {p}
          </span>
        ) : (
          p
        )
      )}
    </p>
  );
}

/**
 * A text box that suggests people after "@". Arrow keys move through the
 * suggestions; Enter or Tab picks one. Ctrl+Enter sends.
 */
function MentionBox({ id, label, value, onChange, users, onSubmit, placeholder }) {
  const ref = useRef(null);
  const [query, setQuery] = useState(null);
  const [active, setActive] = useState(0);

  const matches =
    query === null
      ? []
      : users
          .filter((u) => u.username.toLowerCase().startsWith(query) || u.displayName.toLowerCase().includes(query))
          .slice(0, 6);

  const look = (text, caret) => {
    const m = text.slice(0, caret).match(MENTION_AT_CARET);
    setQuery(m ? m[2].toLowerCase() : null);
    setActive(0);
  };

  const pick = (user) => {
    const el = ref.current;
    const caret = el?.selectionStart ?? value.length;
    const before = value.slice(0, caret).replace(/@([\w.-]{0,32})$/, `@${user.username} `);
    const next = before + value.slice(caret);
    onChange(next);
    setQuery(null);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(before.length, before.length);
    });
  };

  return (
    <div className="granite-mentionbox">
      <TextArea
        ref={ref}
        id={id}
        labelText={label}
        hideLabel
        rows={3}
        placeholder={placeholder}
        value={value}
        aria-autocomplete="list"
        aria-controls={matches.length ? `${id}-mentions` : undefined}
        onChange={(e) => {
          onChange(e.target.value);
          look(e.target.value, e.target.selectionStart);
        }}
        onClick={(e) => look(e.currentTarget.value, e.currentTarget.selectionStart)}
        onKeyDown={(e) => {
          if (matches.length) {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive((a) => (a + 1) % matches.length);
              return;
            }
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((a) => (a - 1 + matches.length) % matches.length);
              return;
            }
            if (e.key === 'Enter' || e.key === 'Tab') {
              e.preventDefault();
              pick(matches[active]);
              return;
            }
            if (e.key === 'Escape') {
              setQuery(null);
              return;
            }
          }
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            onSubmit();
          }
        }}
      />
      {matches.length > 0 && (
        <ul id={`${id}-mentions`} role="listbox" aria-label="People to mention" className="granite-mentions">
          {matches.map((u, i) => (
            <li
              key={u.id}
              role="option"
              aria-selected={i === active}
              className={i === active ? 'granite-mentions__item granite-mentions__item--active' : 'granite-mentions__item'}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(u);
              }}
            >
              <Initials name={u.displayName} />
              <span>{u.displayName}</span>
              <span className="granite-muted">@{u.username}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Comments on a task, with @mentions that notify the person mentioned. */
export default function Comments({ task, user, run }) {
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null); // { id, body }
  const users = task.options.users;

  const send = async () => {
    if (!draft.trim() || busy) return;
    setBusy(true);
    const ok = await run(() => api.addComment(task.id, draft));
    setBusy(false);
    if (ok) setDraft('');
  };

  return (
    <section className="granite-section" aria-label="Comments">
      <h2 className="granite-section__title">
        Comments <span className="granite-muted">{task.comments.length || ''}</span>
      </h2>
      <ul className="granite-comments">
        {task.comments.map((c) => (
          <li key={c.id} className="granite-comment">
            <Initials name={c.author ?? '?'} />
            <div className="granite-comment__main">
              <div className="granite-comment__head">
                <strong>{c.author ?? 'Deleted user'}</strong>
                <span className="granite-muted granite-type-helper-text-01">
                  {timeAgo(c.createdAt)}
                  {c.editedAt ? ' · edited' : ''}
                </span>
                {c.userId === user.id && editing?.id !== c.id && (
                  <OverflowMenu aria-label="Comment actions" iconDescription="Comment actions" size="sm" flipped>
                    <OverflowMenuItem itemText="Edit" onClick={() => setEditing({ id: c.id, body: c.body })} />
                    <OverflowMenuItem itemText="Delete" isDelete hasDivider onClick={() => run(() => api.deleteComment(c.id))} />
                  </OverflowMenu>
                )}
              </div>
              {editing?.id === c.id ? (
                <>
                  <MentionBox
                    id={`edit-${c.id}`}
                    label="Edit comment"
                    value={editing.body}
                    users={users}
                    onChange={(body) => setEditing({ id: c.id, body })}
                    onSubmit={async () => {
                      await run(() => api.editComment(c.id, editing.body));
                      setEditing(null);
                    }}
                  />
                  <div className="granite-inline-actions">
                    <Button
                      size="sm"
                      onClick={async () => {
                        await run(() => api.editComment(c.id, editing.body));
                        setEditing(null);
                      }}
                    >
                      Save
                    </Button>
                    <Button size="sm" kind="ghost" onClick={() => setEditing(null)}>
                      Cancel
                    </Button>
                  </div>
                </>
              ) : (
                <CommentBody body={c.body} users={users} />
              )}
            </div>
          </li>
        ))}
      </ul>
      {task.canComment ? (
        <div className="granite-comment-new">
          <MentionBox
            id="new-comment"
            label="Write a comment"
            placeholder="Write a comment. Type @ to mention someone. Ctrl+Enter sends."
            value={draft}
            users={users}
            onChange={setDraft}
            onSubmit={send}
          />
          <div className="granite-inline-actions">
            <Button size="sm" renderIcon={Send} disabled={busy || !draft.trim()} onClick={send}>
              Comment
            </Button>
          </div>
        </div>
      ) : (
        <p className="granite-muted granite-type-body-compact-01">You can read comments here but not add them.</p>
      )}
    </section>
  );
}
