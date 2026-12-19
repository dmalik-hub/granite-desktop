// The signed-in user's running timer, shared by the header and task pages.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';

const TimerContext = createContext(null);

export function TimerProvider({ children }) {
  const [timer, setTimer] = useState(null);
  const [now, setNow] = useState(Date.now());
  // Bumped after every start or stop so open task pages reload their entries.
  const [changes, setChanges] = useState(0);

  const refresh = useCallback(() => api.currentTimer().then(setTimer).catch(console.error), []);
  useEffect(() => {
    refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [refresh]);

  // Tick once a second only while a timer runs.
  useEffect(() => {
    if (!timer) return undefined;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [timer]);

  const start = useCallback(async (taskId, description) => {
    const t = await api.startTimer(taskId, description);
    setTimer(t);
    setChanges((n) => n + 1);
    return t;
  }, []);

  const stop = useCallback(async () => {
    await api.stopTimer();
    setTimer(null);
    setChanges((n) => n + 1);
  }, []);

  const value = useMemo(
    () => ({
      timer,
      elapsed: timer ? Math.max(0, Math.floor((now - Date.parse(timer.startedAt)) / 1000)) : 0,
      start,
      stop,
      refresh,
      changes
    }),
    [timer, now, start, stop, refresh, changes]
  );
  return <TimerContext.Provider value={value}>{children}</TimerContext.Provider>;
}

export const useTimer = () => useContext(TimerContext);
