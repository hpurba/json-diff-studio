import { mkdir, writeFile } from 'node:fs/promises'
import { makeFixture, tinyPair } from '../src/demo/fixtures'
const dir = new URL('../public/examples/', import.meta.url)
await mkdir(dir, { recursive: true })
for (const [name, pair] of Object.entries({
  tiny: tinyPair,
  inventory: makeFixture('mixed'),
  benchmark: makeFixture('scale'),
})) {
  for (const [side, snapshot] of Object.entries(pair)) {
    await writeFile(
      new URL(name + '-' + side + '.json', dir),
      JSON.stringify(snapshot, null, 2) + '\n',
    )
  }
}
