import type { ReactElement } from 'react'

/**
 * The table of screens (`app/screens.tsx`) with every screen already loaded, which is what the
 * cases of the portal are handed (`test/setup.ts`, where the reason is written). A module of its
 * own since 30.12.2026, because one file needs the same table with a few screens left unloaded
 * (`pages/backAfterSending.test.tsx`).
 */
export async function withEveryScreenLoaded(actual: typeof import('../app/screens')) {
  const drawn = new Map<unknown, ReactElement>()

  for (const load of [...Object.values(actual.SCREENS), ...actual.DETAILS.map((one) => one.load)]) {
    drawn.set(load, await load())
  }

  return {
    ...actual,
    lazyRoute: (path: string, load: Parameters<(typeof actual)['lazyRoute']>[1]) => {
      const element = drawn.get(load)

      return element === undefined ? actual.lazyRoute(path, load) : { path, element: actual.guarded(path, element) }
    },
  }
}
