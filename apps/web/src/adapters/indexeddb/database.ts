// Opening the database without ever rewriting one that this version does not understand.
import { Dexie, type DexieOptions } from 'dexie'

const NAME = 'bonusbojai'
/** Structure version of the database, separate from the schemaVersion of records. */
const VERSION = 1
/** Dexie stores its version numbers multiplied by ten. */
const NATIVE_VERSION = VERSION * 10
export const PLANS = 'plans'
export const DRAFTS = 'drafts'

/**
 * Opens whatever is stored, as it is. Declaring a schema here would let Dexie add stores to,
 * and raise the version of, a database written by a later app.
 */
async function openAsStored(options: DexieOptions) {
  const db = new Dexie(NAME, { ...options, allowEmptyDB: true, autoOpen: false })
  await db.open()
  return db
}

async function createStructure(options: DexieOptions) {
  const db = new Dexie(NAME, options)
  db.version(VERSION).stores({ [PLANS]: 'id', [DRAFTS]: 'slot' })
  try {
    await db.open()
  } finally {
    db.close()
  }
}

async function connect(options: DexieOptions) {
  let db = await openAsStored(options)
  const empty = () => db.backendDB().objectStoreNames.length === 0
  if (db.backendDB().version < NATIVE_VERSION && empty()) {
    db.close()
    await createStructure(options)
    db = await openAsStored(options)
  }
  const { version, objectStoreNames } = db.backendDB()
  if (
    version !== NATIVE_VERSION ||
    !objectStoreNames.contains(PLANS) ||
    !objectStoreNames.contains(DRAFTS)
  ) {
    db.close()
    throw new Error('Incompatible database')
  }
  return db
}

/**
 * One shared connection. A failed or closed one is replaced on the next call, which checks
 * the structure again, for example after a newer tab has upgraded it.
 */
export function connection(options: DexieOptions) {
  let current: Promise<Dexie> | null = null
  return async function database(): Promise<Dexie> {
    const pending = current
    if (pending) {
      const db = await pending
      if (db.isOpen()) return db
      if (current === pending) current = null
    }
    if (!current) {
      const next = connect(options)
      current = next
      next.catch(() => {
        if (current === next) current = null
      })
    }
    return current
  }
}
