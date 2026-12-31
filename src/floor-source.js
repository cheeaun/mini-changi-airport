// Browsers load the transformed JSON module. Node tests read JSON directly.
export function importFloors() {
  if (typeof window === 'undefined')
    return import(/* @vite-ignore */ '../data/floors.json', {
      with: { type: 'json' },
    })
  return import('../data/floors.json')
}
