import { MODELS, runAi, type AiProgress } from './worker';

// Text AI providers, all free for the user:
//  - auto: cloud first, then the in-browser model if the device has WebGPU.
//  - cloud: Pollinations.ai text API (free, no account, open models; rate-limited).
//  - browser: Qwen2.5 Instruct (Apache-2.0) running on the device via Transformers.js.
//  - ollama: any open model on the user's own computer (https://ollama.com).
//  - templates: instant offline structure, no download (generic wording).
export type LlmProvider = 'auto' | 'cloud' | 'browser' | 'ollama' | 'templates';
export interface LlmSettings { provider: LlmProvider; ollamaUrl: string; ollamaModel: string; big: boolean }

const KEY = 'cs-llm-v2';
export function getLlmSettings(): LlmSettings {
  const def: LlmSettings = { provider: 'auto', ollamaUrl: 'http://localhost:11434', ollamaModel: 'llama3.2', big: false };
  try { return { ...def, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return def; }
}
export function setLlmSettings(s: LlmSettings) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ } }

export interface ChatMsg { role: 'system' | 'user' | 'assistant'; content: string }

async function cloudChat(messages: ChatMsg[], maxTokens: number, json: boolean): Promise<string> {
  let last: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 90_000);
      const res = await fetch('https://text.pollinations.ai/openai', {
        method: 'POST', signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'openai', messages, max_tokens: maxTokens, temperature: 0.8, referrer: 'aiclipstudio', private: true, ...(json ? { response_format: { type: 'json_object' } } : {}) }),
      });
      clearTimeout(timer);
      if (res.status === 429) { await new Promise((r) => setTimeout(r, 5000 * (attempt + 1))); continue; }
      if (!res.ok) throw new Error(`IA en la nube respondió ${res.status}`);
      const j = await res.json();
      const text = j.choices?.[0]?.message?.content;
      if (typeof text === 'string' && text.trim()) return text;
      throw new Error('Respuesta vacía');
    } catch (e) { last = e; }
  }
  throw last instanceof Error ? last : new Error('La IA en la nube no respondió');
}

async function hasWebGPU() {
  try { return !!(await (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu?.requestAdapter()); } catch { return false; }
}

export async function chat(messages: ChatMsg[], opts: { maxTokens?: number; onToken?: (t: string) => void; onProgress?: (p: AiProgress) => void; settings?: LlmSettings; json?: boolean } = {}): Promise<string> {
  const s = opts.settings ?? getLlmSettings();
  if (s.provider === 'templates') throw new Error('templates');
  if (s.provider === 'cloud' || s.provider === 'auto') {
    try {
      opts.onProgress?.({ loaded: 1, total: 1, stage: 'running' });
      const out = await cloudChat(messages, opts.maxTokens ?? 1200, !!opts.json);
      opts.onToken?.(out);
      return out;
    } catch (e) {
      if (s.provider === 'cloud' || !(await hasWebGPU())) throw e;
      // auto: fall back to the on-device model when the device can run it fast.
    }
  }
  if (s.provider === 'ollama') {
    const res = await fetch(`${s.ollamaUrl.replace(/\/$/, '')}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: s.ollamaModel, messages, stream: true, options: { num_predict: opts.maxTokens ?? 800, temperature: 0.8 } }),
    });
    if (!res.ok || !res.body) throw new Error(`Ollama respondió ${res.status}. ¿Está abierto y con OLLAMA_ORIGINS="*"?`);
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let out = '', buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split('\n'); buf = lines.pop() ?? '';
      for (const l of lines) {
        if (!l.trim()) continue;
        const piece = JSON.parse(l).message?.content ?? '';
        out += piece; opts.onToken?.(piece);
      }
    }
    return out;
  }
  if (s.provider !== 'browser' && s.provider !== 'auto') throw new Error('Proveedor desconocido');
  return runAi<string>('text-generation', s.big ? MODELS.llmBig : MODELS.llm, messages, { max_new_tokens: opts.maxTokens ?? 700 }, { onProgress: opts.onProgress, onToken: opts.onToken });
}

/** Extracts the first JSON value from a model answer (small models add chatter). */
export function parseJsonLoose<T>(text: string): T | null {
  const clean = text.replace(/```(?:json)?/g, '');
  for (const [open, close] of [['[', ']'], ['{', '}']] as const) {
    const a = clean.indexOf(open), b = clean.lastIndexOf(close);
    if (a >= 0 && b > a) {
      const chunk = clean.slice(a, b + 1);
      try { return JSON.parse(chunk) as T; } catch {
        try { return JSON.parse(chunk.replace(/,\s*([}\]])/g, '$1').replace(/[“”]/g, '"')) as T; } catch { /* try next */ }
      }
    }
  }
  return null;
}
