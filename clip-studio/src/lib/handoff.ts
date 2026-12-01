// Passes work between tools (idea → script → video) within the session.
import type { Idea } from './ai/ideas';
import type { Script } from './ai/script';

const K = 'cs-handoff';
interface Handoff { idea?: Idea; script?: Script }
export function setHandoff(h: Handoff) { try { sessionStorage.setItem(K, JSON.stringify({ ...getHandoff(), ...h })); } catch { /* ignore */ } }
export function getHandoff(): Handoff { try { return JSON.parse(sessionStorage.getItem(K) || '{}'); } catch { return {}; } }
