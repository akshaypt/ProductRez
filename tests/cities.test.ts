import { describe, expect, it } from 'vitest'
import { citiesOf } from '../src/lib/cities'

describe('city names from a role location', () => {
  it('takes the city from the usual shapes', () => {
    expect(citiesOf('Bengaluru, Karnataka')).toEqual(['Bengaluru'])
    expect(citiesOf('Bangalore,India')).toEqual(['Bengaluru']) // spelling variants join up
    expect(citiesOf('Gurgaon, Haryana')).toEqual(['Gurugram'])
    expect(citiesOf('IN - Bengaluru, India; India')).toEqual(['Bengaluru'])
    expect(citiesOf('Noida, Uttar Pradesh')).toEqual(['Noida'])
    expect(citiesOf('McLean, VA; Richmond, VA; New York, NY; United States of America')).toEqual(['McLean', 'Richmond', 'New York'])
  })
  it('handles remote markers and several places', () => {
    expect(citiesOf('New York - Remote; Austin - Remote; California - Remote')).toEqual(['New York', 'Austin'])
    expect(citiesOf('Remote, United States')).toEqual([])
    expect(citiesOf('Remote')).toEqual([])
    expect(citiesOf('Seattle (Hybrid) | Remote')).toEqual(['Seattle'])
  })
  it('ignores country and state codes and "Only" text', () => {
    expect(citiesOf('IL - Chicago')).toEqual(['Chicago'])
    expect(citiesOf('GB')).toEqual([])
    expect(citiesOf('IL')).toEqual([])
    expect(citiesOf('US Only')).toEqual([])
    expect(citiesOf('Remote - US Only')).toEqual([])
    expect(citiesOf('London, GB')).toEqual(['London'])
  })
  it('ignores countries, states and vague text', () => {
    for (const l of ['India', 'United States', 'India or the US', '2 Locations', 'Worldwide', 'Karnataka', '']) expect(citiesOf(l), l).toEqual([])
  })
})
