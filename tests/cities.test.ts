import { describe, expect, it } from 'vitest'
import { citiesOf } from '../src/lib/cities'

describe('city names from a role location', () => {
  it('takes the city from the usual shapes', () => {
    expect(citiesOf('Bengaluru, Karnataka')).toEqual(['Bengaluru'])
    expect(citiesOf('Bangalore,India')).toEqual(['Bengaluru']) // spelling variants join up
    expect(citiesOf('Gurgaon, Haryana')).toEqual(['Gurugram'])
    expect(citiesOf('IN - Bengaluru, India; India')).toEqual(['Bengaluru'])
    expect(citiesOf('Noida, Uttar Pradesh')).toEqual(['Noida'])
    expect(citiesOf('Office - USA - CA - Headquarters; United States of America')).toEqual([]) // an office label, not a city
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
  it('folds area, district and region names into the city', () => {
    for (const l of ['Greater Bengaluru Area', 'Bangalore Urban, Karnataka, India', 'Bangalore Urban district, India', 'Bengaluru East, Karnataka, India', 'IN - Bengaluru, India']) expect(citiesOf(l), l).toEqual(['Bengaluru'])
    expect(citiesOf('Greater Hyderabad Area')).toEqual(['Hyderabad'])
    expect(citiesOf('Mumbai Metropolitan Region')).toEqual(['Mumbai'])
    expect(citiesOf('Pune Division, Maharashtra, India')).toEqual(['Pune'])
    expect(citiesOf('Salt Lake City, UT')).toEqual(['Salt Lake City'])
    expect(citiesOf('West Palm Beach, FL')).toEqual(['West Palm Beach'])
  })
  it('finds the city when the country or state comes first', () => {
    expect(citiesOf('US, CA, Santa Clara; US, NY, Remote')).toEqual(['Santa Clara'])
    expect(citiesOf('India, Hyderabad, Telangana; India, Ahmedabad, Gujarat; India')).toEqual(['Hyderabad', 'Ahmedabad'])
    expect(citiesOf('United States of America, New York, New York; United States of America')).toEqual(['New York'])
    expect(citiesOf('Texas - Austin')).toEqual(['Austin'])
    expect(citiesOf('Washington - Seattle Campus; USA - Illinois - Chicago')).toEqual(['Seattle', 'Chicago'])
    expect(citiesOf('US - Foster City, CA; US - Austin, TX; United States of America')).toEqual(['Foster City', 'Austin'])
    expect(citiesOf('CHARLOTTE, NC')).toEqual(['Charlotte'])
  })
})
