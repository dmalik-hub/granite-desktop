// Download progress for Help > Update app: a small panel in the corner with a
// Carbon ProgressBar, MB downloaded, speed in MB/s, time left and Cancel.
import { useEffect, useState } from 'react';
import { Button, Layer, ProgressBar, Tile } from '@carbon/react';

const MB = 1024 * 1024;
const mb = (bytes) => (bytes / MB).toFixed(bytes >= 100 * MB ? 0 : 1);

function timeLeft(s) {
  if (!s.bytesPerSecond || !s.total || s.transferred >= s.total) return null;
  const secs = Math.round((s.total - s.transferred) / s.bytesPerSecond);
  if (secs < 60) return `${secs} s left`;
  return `${Math.round(secs / 60)} min left`;
}

export default function UpdatePanel() {
  const [status, setStatus] = useState(null);
  const [cancelling, setCancelling] = useState(false);

  useEffect(
    () =>
      window.granite?.updates?.onStatus((s) => {
        setStatus(s);
        if (s.state !== 'downloading') setCancelling(false);
      }),
    []
  );

  useEffect(() => {
    if (status?.state !== 'cancelled' && status?.state !== 'downloaded') return undefined;
    const t = setTimeout(() => setStatus(null), 6000);
    return () => clearTimeout(t);
  }, [status?.state]);

  if (!status) return null;
  const downloading = status.state === 'downloading';
  const label = {
    downloading: `Downloading Granite ${status.version}`,
    downloaded: `Granite ${status.version} is ready to install`,
    cancelled: 'Update cancelled',
    error: 'Update failed'
  }[status.state];

  let helper = '';
  if (downloading) {
    const parts = [];
    if (status.total) parts.push(`${mb(status.transferred)} of ${mb(status.total)} MB`);
    parts.push(status.bytesPerSecond ? `${(status.bytesPerSecond / MB).toFixed(1)} MB/s` : 'Starting…');
    const left = timeLeft(status);
    if (left) parts.push(left);
    helper = parts.join(' · ');
  } else if (status.state === 'error') helper = status.message;
  else if (status.state === 'cancelled') helper = 'Nothing was changed. Choose Help > Update app to try again.';
  else helper = 'Choose Restart now in the dialog to finish.';

  return (
    <div className="granite-update" role="status" aria-live="polite">
      <Layer>
        <Tile className="granite-update__tile">
          <ProgressBar
            label={label}
            helperText={helper}
            value={downloading ? (status.total ? Math.round(status.percent ?? 0) : undefined) : undefined}
            status={downloading ? 'active' : status.state === 'downloaded' ? 'finished' : status.state === 'error' ? 'error' : 'active'}
          />
          <div className="granite-update__actions">
            {downloading ? (
              <Button
                kind="ghost"
                size="sm"
                disabled={cancelling}
                onClick={() => {
                  setCancelling(true);
                  window.granite.updates.cancel();
                }}
              >
                {cancelling ? 'Cancelling…' : 'Cancel'}
              </Button>
            ) : (
              <Button kind="ghost" size="sm" onClick={() => setStatus(null)}>
                Close
              </Button>
            )}
          </div>
        </Tile>
      </Layer>
    </div>
  );
}
