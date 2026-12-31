import { readFile, writeFile } from 'node:fs/promises'

const root = new URL('../', import.meta.url)
const floors = JSON.parse(await readFile(new URL('data/floors.json', root)))
const doors = []
for (const [level, floor] of Object.entries(floors))
  for (const [, title, x, z] of floor.places)
    if (/^(Door|Entrance) [0-9]/.test(title)) doors.push([level, title, x, z])
await writeFile(
  new URL('data/doors.json', root),
  JSON.stringify(doors) + '\n',
)
console.log(doors.length, 'door markers saved')
