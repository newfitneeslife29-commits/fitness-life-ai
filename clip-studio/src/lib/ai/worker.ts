// Main-thread client for the AI worker.
export interface AiProgress { loaded: number; total: number; file?: string; stage: 'download' | 'running' }
type Pending = { resolve: (v: any) => void; reject: (e: Error) => void; onProgress?: (p: AiProgress) => void; onToken?: (t: string) => void; files: Map<string, [number, number]> };

let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, Pending>();

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL('../../workers/ai.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (ev) => {
      const m = ev.data; const p = pending.get(m.id);
      if (!p) return;
      if (m.type === 'progress') {
        p.files.set(m.file, [m.loaded, m.total]);
        let l = 0, t = 0; p.files.forEach(([a, b]) => { l += a; t += b; });
        p.onProgress?.({ loaded: l, total: t, file: m.file, stage: 'download' });
      } else if (m.type === 'status') p.onProgress?.({ loaded: 1, total: 1, stage: 'running' });
      else if (m.type === 'token') p.onToken?.(m.text);
      else if (m.type === 'done') { pending.delete(m.id); p.resolve(m.result); }
      else if (m.type === 'error') { pending.delete(m.id); p.reject(new Error(m.error)); }
    };
  }
  return worker;
}

export function runAi<T = any>(task: string, model: string, input: unknown, options?: Record<string, unknown>, cb?: { onProgress?: (p: AiProgress) => void; onToken?: (t: string) => void; dtype?: string }, transfer: Transferable[] = []): Promise<T> {
  const id = ++seq;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve, reject, onProgress: cb?.onProgress, onToken: cb?.onToken, files: new Map() });
    getWorker().postMessage({ id, task, model, input, options, dtype: cb?.dtype }, transfer);
  });
}

export const MODELS = {
  whisper: { tiny: 'onnx-community/whisper-tiny_timestamped', base: 'onnx-community/whisper-base_timestamped' },
  llm: 'onnx-community/Qwen2.5-0.5B-Instruct',
  llmBig: 'onnx-community/Qwen2.5-1.5B-Instruct',
  depth: 'onnx-community/depth-anything-v2-small',
  bgRemoval: 'Xenova/modnet',
  translate: (from: string, to: string) => `Xenova/opus-mt-${from}-${to}`,
};
