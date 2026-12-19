import { Button, OverflowMenu, OverflowMenuItem } from '@carbon/react';
import { Attachment, Document } from '@carbon/icons-react';
import { fileSize, timeAgo } from './format.js';
import { api } from '../api.js';

/** Files attached to a task. They are copied into Granite's data folder. */
export default function Attachments({ task, editable, run }) {
  return (
    <section className="granite-section" aria-label="Attachments">
      <div className="granite-section__head">
        <h2 className="granite-section__title">
          Attachments <span className="granite-muted">{task.attachments.length || ''}</span>
        </h2>
        {editable && (
          <Button kind="ghost" size="sm" renderIcon={Attachment} onClick={() => run(() => api.addAttachments(task.id))}>
            Attach files
          </Button>
        )}
      </div>
      {task.attachments.length === 0 ? (
        <p className="granite-muted granite-type-body-compact-01">No files yet. Files you attach are copied into Granite, so they stay with the task.</p>
      ) : (
        <ul className="granite-files">
          {task.attachments.map((a) => (
            <li key={a.id} className="granite-files__item">
              <Document size={20} aria-hidden="true" className="granite-files__icon" />
              <span className="granite-files__text">
                <button type="button" className="granite-link-button" onClick={() => run(() => api.openAttachment(a.id))}>
                  {a.fileName}
                </button>
                <span className="granite-muted granite-type-helper-text-01">
                  {fileSize(a.size)} · {a.uploadedBy ?? 'someone'} · {timeAgo(a.createdAt)}
                </span>
              </span>
              <OverflowMenu aria-label={`${a.fileName} actions`} iconDescription={`${a.fileName} actions`} size="sm" flipped>
                <OverflowMenuItem itemText="Open" onClick={() => run(() => api.openAttachment(a.id))} />
                <OverflowMenuItem itemText="Show in folder" onClick={() => run(() => api.showAttachment(a.id))} />
                {editable && (
                  <OverflowMenuItem itemText="Remove" isDelete hasDivider onClick={() => run(() => api.deleteAttachment(a.id))} />
                )}
              </OverflowMenu>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
