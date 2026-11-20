// Reproducible CPU timings for the standalone browser's pure data pipeline.
import { performance } from 'node:perf_hooks'
import { compareJson } from '../src/core'
import { demoProjections, makeFixture } from '../src/demo/fixtures'
import { getPatterns, projectTable } from '../src/projection'

const fixture = makeFixture('scale')
const beforeText = JSON.stringify(fixture.before)
const afterText = JSON.stringify(fixture.after)
const phases = {
  'Parse both snapshots': [] as number[],
  'Validate and compare': [] as number[],
  'Project named rows': [] as number[],
  'Group patterns': [] as number[],
}
let dimensions = ''
for (let run = 0; run < 18; run++) {
  const start = performance.now()
  const before: unknown = JSON.parse(beforeText)
  const after: unknown = JSON.parse(afterText)
  const parsed = performance.now()
  const diff = compareJson(before, after)
  const compared = performance.now()
  const table = projectTable(diff, demoProjections[0])
  const projected = performance.now()
  const groups = getPatterns(table)
  const end = performance.now()
  if (run < 3) continue
  phases['Parse both snapshots'].push(parsed - start)
  phases['Validate and compare'].push(compared - parsed)
  phases['Project named rows'].push(projected - compared)
  phases['Group patterns'].push(end - projected)
  dimensions =
    table.rows.length +
    ' rows × ' +
    table.columns.length +
    ' fields, ' +
    diff.events.length +
    ' canonical events, ' +
    groups.length +
    ' repeated transitions'
}
console.log(dimensions)
console.log(
  'Node ' +
    process.version +
    ' / ' +
    process.platform +
    '-' +
    process.arch +
    ', 15 measured runs after 3 warmups.',
)
for (const [phase, samples] of Object.entries(phases)) {
  samples.sort((a, b) => a - b)
  console.log(
    phase.padEnd(23) +
      ' median ' +
      samples[7].toFixed(2) +
      ' ms, range ' +
      samples[0].toFixed(2) +
      '–' +
      samples[14].toFixed(2) +
      ' ms',
  )
}
