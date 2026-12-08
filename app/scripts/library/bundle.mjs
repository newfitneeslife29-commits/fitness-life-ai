// Builds the two files the app reads from source.json + es.json:
//   catalog.json   slim list bundled with the app (names, muscle, equipment...)
//   steps-en.json  English steps, loaded only when an exercise is opened
// (es.json is loaded the same way for Spanish.)
//   node scripts/library/bundle.mjs
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/data/library')
const { fedbSha, exercises } = JSON.parse(fs.readFileSync(path.join(dir, 'source.json'), 'utf8'))
const esFile = path.join(dir, 'es.json')
const es = fs.existsSync(esFile) ? JSON.parse(fs.readFileSync(esFile, 'utf8')) : {}

const catalog = {
  fedbSha,
  exercises: exercises.map((e) => {
    const row = { id: e.id, src: e.src, en: e.name, muscle: e.muscle, equipment: e.equipment, category: e.category, level: e.level }
    if (es[e.id]?.name) row.es = es[e.id].name
    if (e.secondary?.length) row.secondary = e.secondary
    if (e.gif) row.gif = e.gif
    return row
  }),
}
const steps = Object.fromEntries(exercises.map((e) => [e.id, e.steps]))
fs.writeFileSync(path.join(dir, 'catalog.json'), JSON.stringify(catalog) + '\n')
fs.writeFileSync(path.join(dir, 'steps-en.json'), JSON.stringify(steps) + '\n')
console.log(`catalog: ${catalog.exercises.length} exercises, ${Object.keys(es).length} in Spanish`)
