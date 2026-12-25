import { memoryStore } from '../fakes/plan-store.js'
import { planStoreContract } from './plan-store.contract.js'

planStoreContract('in-memory', async () => memoryStore())
