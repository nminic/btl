import { describe, expect, it } from 'vitest'

import { domainOf } from './sponsorTableList'

describe('the domain of the page of a sponsor, only for recognising it', () => {
  it('is the host of the link without a leading „www.”', () => {
    expect(domainOf('https://www.volt.primer.rs/stranica?x=1')).toBe('volt.primer.rs')
    expect(domainOf('https://sofra.primer.rs/')).toBe('sofra.primer.rs')
  })

  it('is the link as it was entered where a browser cannot read it as one', () => {
    expect(domainOf('sofra bez adrese')).toBe('sofra bez adrese')
  })
})
