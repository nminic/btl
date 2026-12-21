import { describe, expect, it, vi } from 'vitest'

import { domainOf, lettersIn } from './sponsorTableList'

describe('the domain of the page of a sponsor, only for recognising it', () => {
  it('is the host of the link without a leading „www.”', () => {
    expect(domainOf('https://www.volt.primer.rs/stranica?x=1')).toBe('volt.primer.rs')
    expect(domainOf('https://sofra.primer.rs/')).toBe('sofra.primer.rs')
  })

  it('is the link as it was entered where a browser cannot read it as one', () => {
    expect(domainOf('sofra bez adrese')).toBe('sofra bez adrese')
  })
})

describe('how many letters a description has', () => {
  it('counts a letter once however many bytes it takes, ignores the spaces round it, and counts nothing as none', () => {
    expect(lettersIn('  čšž ')).toBe(3)
    expect(lettersIn('')).toBe(0)
    expect(lettersIn(null)).toBe(0)
  })
})

describe('the ceiling on a description', () => {
  it('is the number the form of a sponsor refuses past, and 200 where the form names none', async () => {
    const real = await import('./entityForms')
    const { DESCRIPTION_AT_MOST } = await import('./sponsorTableList')

    expect(DESCRIPTION_AT_MOST).toBe(real.SPONSORS.form.fields.find((one) => one.name === 'descriptionSr')?.maxLength)

    vi.resetModules()
    vi.doMock('./entityForms', () => ({ SPONSORS: { form: { fields: [] } } }))

    const bare = await import('./sponsorTableList')

    expect(bare.DESCRIPTION_AT_MOST).toBe(200)
    vi.doUnmock('./entityForms')
    vi.resetModules()
  })
})
