import { useCallback, useEffect, useRef, useState } from 'react';
import type { Project } from './project';
import { getProject, saveProject } from './db';
import { syncProjectToCloud, useAuth } from './auth';

/** Loads a project and autosaves every change (debounced), with undo/redo. */
export function useProject(id: string | undefined) {
  const [project, setProjectState] = useState<Project | null>(null);
  const [saved, setSaved] = useState<'saved' | 'saving' | 'idle'>('idle');
  const [missing, setMissing] = useState(false);
  const past = useRef<Project[]>([]);
  const future = useRef<Project[]>([]);
  const timer = useRef<number>(0);
  const cloudTimer = useRef<number>(0);
  const { account } = useAuth();
  const [, force] = useState(0);

  useEffect(() => {
    if (!id) return;
    getProject(id).then((p) => { setProjectState(p ?? null); setMissing(!p); past.current = []; future.current = []; });
  }, [id]);

  const persist = useCallback((p: Project) => {
    setSaved('saving');
    clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => {
      await saveProject(p);
      setSaved('saved');
      clearTimeout(cloudTimer.current);
      cloudTimer.current = window.setTimeout(() => { syncProjectToCloud(p, account).catch(() => {}); }, 4000);
    }, 500);
  }, [account]);

  /** `history: false` for continuous changes (dragging) after a checkpoint. */
  const update = useCallback((fn: (p: Project) => Project, history = true) => {
    setProjectState((prev) => {
      if (!prev) return prev;
      const next = { ...fn(prev), updatedAt: Date.now() };
      if (history) { past.current.push(prev); if (past.current.length > 100) past.current.shift(); future.current = []; }
      persist(next);
      return next;
    });
  }, [persist]);

  const checkpoint = useCallback(() => {
    setProjectState((prev) => { if (prev) { past.current.push(prev); future.current = []; } return prev; });
  }, []);

  const undo = useCallback(() => {
    setProjectState((cur) => {
      const prev = past.current.pop();
      if (!prev || !cur) return cur;
      future.current.push(cur); persist(prev); force((n) => n + 1);
      return prev;
    });
  }, [persist]);
  const redo = useCallback(() => {
    setProjectState((cur) => {
      const next = future.current.pop();
      if (!next || !cur) return cur;
      past.current.push(cur); persist(next); force((n) => n + 1);
      return next;
    });
  }, [persist]);

  return { project, missing, update, checkpoint, undo, redo, canUndo: past.current.length > 0, canRedo: future.current.length > 0, saved };
}
