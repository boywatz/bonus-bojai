// Test page only: built by the spec below and never part of the app's build.
import { createLocalPlanner } from '../../../apps/web/src/app/planner'
import { content } from '../../../tests/fakes/fixtures'

const planner = createLocalPlanner()
const blocked: string[] = []
document.addEventListener('securitypolicyviolation', (event) =>
  blocked.push(event.violatedDirective + ' ' + event.blockedURI),
)

type Editor = Extract<Awaited<ReturnType<typeof planner.create>>, { ok: true }>['value']
let editor: Editor | null = null

const fill = (name: string, amountSatang: number) => ({
  ...content(editor!.content().id),
  name,
  expenses: [{ id: 'e1', name: 'ตั๋ว', amountSatang, enabled: true, iconId: 'plane' as const }],
})

export const harness = {
  blocked,
  /** The app's policy allows no connections, so this shows whether it is in force. */
  probe: () =>
    fetch('/__harness__/probe').then(
      () => 'allowed',
      () => 'blocked',
    ),
  async start() {
    const result = await planner.create(2570)
    if (result.ok) editor = result.value
    return result.ok ? 'ok' : result.error.kind
  },
  async open(id: string) {
    const opened = await planner.open(id)
    if (!opened.ok || !opened.value) return null
    const { plan, draft } = opened.value
    if (draft) {
      const resumed = await planner.resume(draft)
      if (resumed.ok) editor = resumed.value
    } else editor = planner.edit(plan)
    return {
      saved: plan.expenses[0]?.amountSatang,
      working: editor!.content().expenses[0]?.amountSatang,
    }
  },
  change(name: string, amountSatang: number) {
    editor!.change(fill(name, amountSatang))
  },
  status: () => editor!.draftStatus().kind,
  async save() {
    const result = await editor!.save()
    return result.ok ? { kind: 'ok', id: result.value.id } : { kind: result.error.kind, id: null }
  },
  async count() {
    const listed = await planner.list()
    return listed.ok ? listed.value.used : -1
  },
}

declare global {
  interface Window {
    harness: typeof harness
  }
}
window.harness = harness
