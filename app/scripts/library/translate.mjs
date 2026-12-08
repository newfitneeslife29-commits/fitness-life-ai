// Translates the exercise library (names and steps) from English to Spanish.
//
//   ANTHROPIC_API_KEY=... node scripts/library/translate.mjs
//
// Reads src/data/library/source.json and writes src/data/library/es.json as
// { "<id>": { "name": "...", "steps": ["...", ...] } }. Only exercises that
// are missing from es.json (or whose step count no longer matches) are sent,
// so a re-run after a small change to the source costs almost nothing.
// Runs in CI (.github/workflows/exercise-library.yml); needs @anthropic-ai/sdk.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import Anthropic from '@anthropic-ai/sdk'

const here = path.dirname(fileURLToPath(import.meta.url))
const dir = path.resolve(here, '../../src/data/library')
const sourceFile = path.join(dir, 'source.json')
const outFile = path.join(dir, 'es.json')

const BATCH = 20
const PARALLEL = 4
const MAX_TRIES = 3

const source = JSON.parse(fs.readFileSync(sourceFile, 'utf8')).exercises
const done = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : {}

const valid = (ex, t) =>
  t &&
  typeof t.name === 'string' &&
  t.name.trim() !== '' &&
  Array.isArray(t.steps) &&
  t.steps.length === ex.steps.length &&
  t.steps.every((s) => typeof s === 'string' && s.trim() !== '')

const todo = source.filter((ex) => !valid(ex, done[ex.id]))
console.log(`${source.length} exercises, ${source.length - todo.length} already translated, ${todo.length} to go`)
if (todo.length === 0) process.exit(0)

const SYSTEM = `You translate gym exercise names and instructions from English into Spanish for a fitness app used across Latin America and Spain.

Rules:
- Neutral Latin-American Spanish, addressing the reader as "tú" (imperative: "Acuéstate", "Sujeta", "Baja").
- Keep it natural, the way a personal trainer would say it. Short, clear sentences.
- Keep every step as its own item, in the same order. Never merge, split, drop or add steps. Do not add numbering.
- Use the usual gym terms: press, remo, jalón, sentadilla, zancada, peso muerto, curl, aperturas, elevaciones, fondos, dominadas, flexiones, plancha, polea, mancuernas, barra, barra Z, kettlebell, banco, banda elástica, balón medicinal, fitball, rodillo de espuma, máquina Smith, repeticiones, series.
- Names: translate them into the name a Spanish-speaking lifter would recognize (e.g. "Barbell Bench Press" -> "Press de banca con barra", "Dumbbell Lateral Raise" -> "Elevaciones laterales con mancuernas", "Lat Pulldown" -> "Jalón al pecho"). Keep established English names that are used as-is in Spanish gyms (e.g. "Hip thrust", "Kettlebell swing", "Good morning", "Face pull"). Sentence case, no trailing period.
- Keep units as written (pounds/inches may be converted to kg/cm only when the conversion is exact and obvious; otherwise drop the number rather than invent one).
- Return the same ids you receive.`

const schema = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          steps: { type: 'array', items: { type: 'string' } },
        },
        required: ['id', 'name', 'steps'],
        additionalProperties: false,
      },
    },
  },
  required: ['items'],
  additionalProperties: false,
}

const client = new Anthropic()

async function translate(batch) {
  const payload = batch.map((ex) => ({ id: ex.id, name: ex.name, steps: ex.steps }))
  const stream = client.messages.stream({
    model: 'claude-opus-5-5',
    max_tokens: 16000,
    output_config: { effort: 'low', format: { type: 'json_schema', schema } },
    system: SYSTEM,
    messages: [
      {
        role: 'user',
        content: `Translate these ${batch.length} exercises. Each one must keep exactly as many steps as it has now.\n\n${JSON.stringify(payload, null, 1)}`,
      },
    ],
  })
  const msg = await stream.finalMessage()
  if (msg.stop_reason !== 'end_turn') throw new Error(`stop_reason ${msg.stop_reason}`)
  const text = msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('')
  return { items: JSON.parse(text).items, usage: msg.usage }
}

const save = () => {
  const ordered = {}
  for (const ex of source) if (done[ex.id]) ordered[ex.id] = done[ex.id]
  fs.writeFileSync(outFile, JSON.stringify(ordered, null, 1) + '\n')
}

const queue = []
for (let i = 0; i < todo.length; i += BATCH) queue.push({ batch: todo.slice(i, i + BATCH), tries: 0 })

let inTok = 0
let outTok = 0
let failed = 0

async function worker() {
  for (;;) {
    const job = queue.shift()
    if (!job) return
    job.tries++
    try {
      const { items, usage } = await translate(job.batch)
      inTok += usage.input_tokens
      outTok += usage.output_tokens
      const byId = new Map(items.map((t) => [t.id, t]))
      const missing = []
      for (const ex of job.batch) {
        const t = byId.get(ex.id)
        if (valid(ex, t)) done[ex.id] = { name: t.name.trim(), steps: t.steps.map((s) => s.trim()) }
        else missing.push(ex)
      }
      save()
      console.log(`+${job.batch.length - missing.length} (total ${Object.keys(done).length}/${source.length})`)
      if (missing.length) {
        if (job.tries < MAX_TRIES) queue.push({ batch: missing, tries: job.tries })
        else {
          failed += missing.length
          console.error(`gave up on ${missing.map((e) => e.id).join(', ')}`)
        }
      }
    } catch (err) {
      console.error(`batch failed (try ${job.tries}): ${err.message}`)
      if (job.tries < MAX_TRIES) queue.push(job)
      else failed += job.batch.length
    }
  }
}

await Promise.all(Array.from({ length: PARALLEL }, worker))
save()
const cost = (inTok * 4 + outTok * 20) / 1e6
console.log(`done: ${Object.keys(done).length}/${source.length}, ${failed} failed, ~$${cost.toFixed(2)} (${inTok} in, ${outTok} out)`)
if (failed) process.exitCode = 1
