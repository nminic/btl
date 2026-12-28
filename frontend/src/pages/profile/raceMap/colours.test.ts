import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { KINDS } from './atlas'
import { COLOUR_OF, coloursOn, lighter, rgbOf, withAlpha } from './colours'

/* A CANVAS READS NO STYLESHEET, so a colour written in another form than six digits would be drawn white, and nothing on
   the page would say so. The dots of the profile are asked for the same property, so a light and its dot are one colour. */

const sheets = ['src/styles/tokens.css', 'src/pages/profile/raceMap/RaceMap.css'].map((path) => readFileSync(path, 'utf-8')).join('\n')
const profile = readFileSync('src/pages/Profile.css', 'utf-8')

describe('the colours of the map', () => {
  it.each(Object.entries(COLOUR_OF))('%s is written as six digits', (_, property) => {
    expect(new RegExp(`^\\s*${property}: (#[\\da-f]{6});`, 'm').exec(sheets)?.[1], property).toBeDefined()
  })

  it.each(KINDS)('a light of %s has the colour of its dot', (kind) => {
    const dot = new RegExp(`\\.profile__dot--${kind} \\{[^}]*?(?:background: |border: 2px solid )var\\((--[a-z-]+)\\)`).exec(profile)?.[1]
    const part = new RegExp(`\\.racemap__part--${kind} \\{\\s*background: var\\((--[a-z-]+)\\)`).exec(sheets)?.[1]

    expect(dot).toBe(COLOUR_OF[kind])
    expect(part ?? '--text-muted').toBe(COLOUR_OF[kind])
  })

  it('are read off the element, and white where one is missing', () => {
    const box = document.createElement('div')

    box.style.setProperty('--length-half', ' #3fbf7a')
    document.body.append(box)

    expect(coloursOn(box)('half')).toEqual([63, 191, 122])
    expect(coloursOn(box)('ultra')).toEqual([255, 255, 255])
    box.remove()
  })

  it('are drawn towards white by a part and through by another', () => {
    expect(lighter([0, 100, 255], 0.5)).toEqual([128, 178, 255])
    expect(withAlpha(rgbOf('#0A0b0c'), 0.4)).toBe('rgba(10,11,12,0.4)')
  })
})
