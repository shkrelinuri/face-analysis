// Keeps the photos and points of this tab in the browser, so a refresh does not lose them. Nothing is sent anywhere.
const DAY = 24 * 60 * 60 * 1000
const MARK = 'facescore-tab'
export type KeptPhoto = { data: ArrayBuffer; type: string }
type Entry = { at: number; value: unknown }

/** The tab's own number. It survives a refresh and is gone when the tab is closed. */
function tab() {
  let id = window.sessionStorage.getItem(MARK)
  if (!id) {
    id = `${Date.now()}-${Math.random().toString(36).slice(2)}`
    window.sessionStorage.setItem(MARK, id)
  }
  return id
}

let opening: Promise<IDBDatabase> | undefined
const open = () => (opening ??= new Promise((resolve, reject) => {
  const request = window.indexedDB.open('facescore', 1)
  request.onupgradeneeded = () => request.result.createObjectStore('work')
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
}))
async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const change = (await open()).transaction('work', mode)
  const request = work(change.objectStore('work'))
  return new Promise((resolve, reject) => {
    change.oncomplete = () => resolve(request ? request.result : undefined)
    change.onerror = change.onabort = () => reject(change.error)
  })
}

// Storage can be full or blocked, for example in private windows. Then a refresh starts over, as without this.
export const keep = async (name: string, value: unknown) => { try { await run('readwrite', (store) => store.put({ at: Date.now(), value } satisfies Entry, `${tab()}/${name}`)) } catch { /* see above */ } }
export const recall = async <T,>(name: string): Promise<T | undefined> => { try { return (await run<Entry>('readonly', (store) => store.get(`${tab()}/${name}`)))?.value as T | undefined } catch { return undefined } }
export async function forget() {
  try { await run('readwrite', (store) => { store.delete(IDBKeyRange.bound(`${tab()}/`, `${tab()}/\uffff`)) }) } catch { /* see above */ }
}
/** Removes what tabs that were closed left behind, after a day. */
export async function tidy() {
  try {
    await run('readwrite', (store) => {
      store.openCursor().onsuccess = (event) => {
        const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>).result
        if (!cursor) return
        if ((cursor.value as Entry).at < Date.now() - DAY) cursor.delete()
        cursor.continue()
      }
    })
  } catch { /* see above */ }
}
