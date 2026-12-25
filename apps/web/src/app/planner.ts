// The one place that connects the use cases to the browser. Screens receive the result.
import { createPlanner } from '@bonus/core'
import { createDexiePlanStore } from '../adapters/indexeddb/plan-store'

export function createLocalPlanner() {
  return createPlanner({
    store: createDexiePlanStore(),
    newId: () => crypto.randomUUID(),
    now: () => new Date().toISOString(),
    schedule: (run, delayMs) => {
      const timer = setTimeout(run, delayMs)
      return () => clearTimeout(timer)
    },
  })
}
