import { act } from '@testing-library/react'
import { vi } from 'vitest'
import { intersecting, watcher } from './intersection'
import { must } from './at'

/** One thing the pen was asked for, with what it held at that moment. */
export type Stroke = { did: string; with: unknown[]; fill: string; line: string; alpha: number; dash: number[]; mix: string }

/**
 * THE SCREEN A MAP IS DRAWN ON, for the cases that need one: a canvas that writes down what it is asked for, frames that
 * come when the case says so, and the two watchers of the browser, told by the case what is on the screen.
 *
 * jsdom has none of the four, so without this a map in a case is the list and the words around it, which is what a browser
 * without a canvas shows as well.
 */
export function aMapScreen(size = { width: 720, height: 500 }, { canvases = Infinity } = {}) {
  const strokes: Stroke[] = []
  const frames = new Map<number, FrameRequestCallback>()
  const sights = new Set<{ tell: (seen: boolean, only: string[]) => void; ahead: boolean }>()
  const sizes = new Set<() => void>()
  let [now, handed] = [1000, 0]
  let hidden = false
  let given = 0
  const box = { ...size }
  /* The map does not stand in the corner of the screen, so what is measured on the screen is not yet measured on it. */
  const at = { x: 0, y: 0 }
  /** What stands over the map takes no room until a case says where it stands on the screen. */
  const standing = new Map([
    ['.racemap__over', new DOMRect()],
    ['.racemap__year', new DOMRect()],
  ])

  class Sight {
    private readonly held

    private readonly targets: Element[] = []

    constructor(tell: IntersectionObserverCallback, options?: IntersectionObserverInit) {
      this.held = {
        /* Of what it observes, what matches one of these, or all of it: as a browser tells only of what changed. */
        tell: (seen: boolean, only: string[]) =>
          tell(
            this.targets
              .filter((target) => only.length === 0 || only.some((one) => target.matches(one)))
              .map((target) => intersecting({ isIntersecting: seen, target })),
            watcher(),
          ),
        /* A margin that reaches past the screen is one that looks ahead; one that draws in asks about the screen. */
        ahead: Number.parseFloat(options?.rootMargin ?? '0') > 0,
      }
    }

    observe(target: Element) {
      this.targets.push(target)
      sights.add(this.held)
    }

    disconnect() {
      sights.delete(this.held)
    }
  }

  class Sizes {
    private readonly tell: () => void

    constructor(tell: ResizeObserverCallback) {
      this.tell = () => tell([], new ResizeObserver(() => {}))
    }

    observe() {
      sizes.add(this.tell)
    }

    unobserve() {}

    disconnect() {
      sizes.delete(this.tell)
    }
  }

  function aPen(of: HTMLCanvasElement) {
    const held: Record<string, unknown> = { fillStyle: '', strokeStyle: '', globalAlpha: 1, globalCompositeOperation: 'source-over', canvas: of }
    let dash: number[] = []

    return new Proxy(held, {
      get: (_, name) => {
        if (Object.hasOwn(held, name)) {
          return Reflect.get(held, name)
        }

        return (...given: unknown[]) => {
          if (name === 'setLineDash') {
            dash = Array.isArray(given[0]) ? given[0].map(Number) : []
          }

          strokes.push({
            did: String(name),
            with: given,
            fill: String(held.fillStyle),
            line: String(held.strokeStyle),
            alpha: Number(held.globalAlpha),
            dash,
            mix: String(held.globalCompositeOperation),
          })

          return name === 'measureText' ? { width: String(given[0]).length * 7 } : name === 'createRadialGradient' ? { addColorStop: () => {} } : undefined
        }
      },
    })
  }

  /* Put back one by one, because `vi.unstubAllGlobals` would take the server of the setup down as well. */
  const before = ['IntersectionObserver', 'ResizeObserver', 'Path2D', 'requestAnimationFrame', 'cancelAnimationFrame'].map(
    (name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const,
  )

  vi.stubGlobal('IntersectionObserver', Sight)
  vi.stubGlobal('ResizeObserver', Sizes)
  /* jsdom scrolls nothing. */
  Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: () => {} })
  vi.stubGlobal('Path2D', class { moveTo() {} lineTo() {} closePath() {} })
  vi.stubGlobal('requestAnimationFrame', (tell: FrameRequestCallback) => {
    handed += 1
    frames.set(handed, tell)

    return handed
  })
  vi.stubGlobal('cancelAnimationFrame', (one: number) => frames.delete(one))
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => (hidden ? 'hidden' : 'visible'))
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const over = [...standing].find(([what]) => this.matches(what))
    const map = over === undefined && (this.closest('.racemap__map') !== null || this.dataset.map === 'yes')

    return over === undefined ? new DOMRect(at.x, at.y, map ? box.width : 0, map ? box.height : 0) : over[1]
  })
  /* Written over and not spied on: the type of `getContext` is one overload for each kind of drawing. */
  const real = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext')
  const pens = new WeakMap<HTMLCanvasElement, object>()

  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    value(this: HTMLCanvasElement) {
      if (!pens.has(this) && given === canvases) {
        return null
      }

      given += pens.has(this) ? 0 : 1

      const pen = pens.get(this) ?? aPen(this)

      pens.set(this, pen)

      return pen
    },
  })

  const tellAll = (seen: boolean, ahead: boolean, only: string[] = []) =>
    act(() => {
      for (const one of [...sights].filter((each) => each.ahead === ahead)) {
        one.tell(seen, only)
      }
    })

  return {
    strokes,
    /** How many frames are asked for and have not come: none is a map that stands still. */
    waiting: () => frames.size,
    watched: () => sights.size + sizes.size,
    /** What is observed comes on the screen or leaves it: all of it, or only what matches. */
    see: (seen: boolean, ...only: string[]) => tellAll(seen, false, only),
    /** It comes near, which is when the coasts are asked for. */
    comeNear: (near = true) => tellAll(near, true),
    /** Where the map begins on the screen. */
    move: (x: number, y: number) => Object.assign(at, { x, y }),
    /** Where on the screen something over the map stands. */
    stand: (what: string, x: number, y: number, width: number, height: number) => standing.set(what, new DOMRect(x, y, width, height)),
    hide: (away: boolean) => {
      hidden = away
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'))
      })
    },
    resize: (width: number, height: number) => {
      Object.assign(box, { width, height })
      act(() => sizes.forEach((tell) => tell()))
    },
    /** Lets this many frames come, each this many milliseconds after the one before; fewer where the map stops asking. */
    frames: (count = 1, apart = 16) => {
      let came = 0

      act(() => {
        for (; came < count && frames.size > 0; came++) {
          now += apart

          const [[key, tell]] = [must([...frames][0], 'frame that is waiting')]

          frames.delete(key)
          tell(now)
        }
      })

      return came
    },
    takeDown: () => {
      for (const [name, one] of before) {
        if (one === undefined) {
          Reflect.deleteProperty(globalThis, name)
        } else {
          Object.defineProperty(globalThis, name, one)
        }
      }

      vi.restoreAllMocks()
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView')

      if (real !== undefined) {
        Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', real)
      }
    },
  }
}
