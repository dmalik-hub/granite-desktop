import { useEffect, useState } from 'react';
import { Button, InlineNotification, SkeletonText, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@carbon/react';
import { Undo } from '@carbon/icons-react';
import { clockTime, formatDuration, shortDate, timeAgo, toIsoDate } from '../work/format.js';
import { useTimer } from '../shell/timer.jsx';
import { TimePageHead } from '../time/WeekNav.jsx';
import { api } from '../api.js';

/** Time entries deleted in the last 30 days, which can be restored. */
export default function DeletedTimePage({ navigate }) {
  const [entries, setEntries] = useState(null);
  const [error, setError] = useState(null);
  const { changes, changed } = useTimer();
  useEffect(() => {
    api.deletedTime().then(setEntries).catch((e) => setError(e.message));
  }, [changes]);
  const restore = async (id) => {
    try {
      setEntries(await api.restoreTime(id));
      setError(null);
      changed();
    } catch (e) {
      setError(e.message);
    }
  };
  return (
    <div className="granite-page">
      <TimePageHead title="Recently deleted" description="Deleted time entries can be restored for 30 days." help="deleted" navigate={navigate} />
      {error && <InlineNotification kind="error" title="Something went wrong" subtitle={error} lowContrast onClose={() => setError(null)} />}
      {!entries && !error && <SkeletonText paragraph lineCount={3} />}
      {entries?.length === 0 && <p className="granite-type-body-01 granite-muted">No deleted time entries.</p>}
      {entries?.length > 0 && (
        <div className="granite-table-scroll">
          <Table aria-label="Recently deleted time entries">
            <TableHead>
              <TableRow>
                <TableHeader>Task</TableHeader>
                <TableHeader>Person</TableHeader>
                <TableHeader>Started</TableHeader>
                <TableHeader>Time</TableHeader>
                <TableHeader>Description</TableHeader>
                <TableHeader>Deleted</TableHeader>
                <TableHeader aria-label="Actions" />
              </TableRow>
            </TableHead>
            <TableBody>
              {entries.map((e) => (
                <TableRow key={e.id}>
                  <TableCell>{e.taskTitle ?? 'No task'}</TableCell>
                  <TableCell>{e.who}</TableCell>
                  <TableCell>
                    {shortDate(toIsoDate(new Date(e.startedAt)))}, {clockTime(e.startedAt)}
                  </TableCell>
                  <TableCell>{formatDuration(e.seconds)}</TableCell>
                  <TableCell>{e.description ?? '–'}</TableCell>
                  <TableCell>{timeAgo(e.deletedAt)}</TableCell>
                  <TableCell>
                    <Button kind="ghost" size="sm" renderIcon={Undo} onClick={() => restore(e.id)}>
                      Restore
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
