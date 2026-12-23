// The signed-in user's running timer and the time dialogs, shared by every page.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';

const TimerContext = createContext(null);

export function TimerProvider({ user, children }) {
  const [timer, setTimer] = useState(null);
  // Bumped after every change to time, so open pages reload.
  const [changes, setChanges] = useState(0);
  const [error, setError] = useState(null);
  // The open dialog (time/TimeDialogs.jsx): { kind: 'track' | 'entry' | 'delete' | 'capacity', ... }.
  const [dialog, setDialog] = useState(null);

  const refresh = useCallback(() => api.currentTimer().then(setTimer).catch(console.error), []);
  useEffect(() => {
    refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [refresh]);

  const changed = useCallback(async () => {
    await refresh();
    setChanges((n) => n + 1);
  }, [refresh]);

  const actions = useMemo(() => {
    // Runs a call from a button that has no place of its own for an error.
    const attempt = async (fn) => {
      try {
        await fn();
        setError(null);
      } catch (e) {
        setError(e.message);
      }
      await changed();
    };
    return {
      changed,
      start: (taskId, input) => attempt(() => api.startTimer(taskId, input)),
      continueEntry: (id) => attempt(() => api.continueTime(id)),
      stop: () => attempt(() => api.stopTimer()),
      openTrack: () => setDialog({ kind: 'track' }),
      /** Add time: { task: { id, title }, date, personId }. Edit it: { entry }. */
      openEntry: (options = {}) => setDialog({ kind: 'entry', ...options }),
      deleteEntries: (entries) => setDialog({ kind: 'delete', entries }),
      openCapacity: (person) => setDialog({ kind: 'capacity', person }),
      closeDialog: () => setDialog(null),
      clearError: () => setError(null)
    };
  }, [changed]);

  const canTrack = user.permissions.includes('time.track');
  const value = useMemo(() => ({ timer, changes, dialog, error, canTrack, ...actions }), [timer, changes, dialog, error, canTrack, actions]);
  return <TimerContext.Provider value={value}>{children}</TimerContext.Provider>;
}

export const useTimer = () => useContext(TimerContext);

/** Seconds since an ISO timestamp, every second; 0 without one. Only what uses it renders again. */
export function useElapsed(startedAt) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!startedAt) return undefined;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [startedAt]);
  return startedAt ? Math.max(0, Math.floor((now - Date.parse(startedAt)) / 1000)) : 0;
}
