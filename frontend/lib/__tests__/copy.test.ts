import { copy } from '../copy'

describe('copy.models.buildCount', () => {
  it('singular uses "person has"', () => {
    expect(copy.models.buildCount(1)).toBe('1 person has built this')
  })
  it('plural uses "people have"', () => {
    expect(copy.models.buildCount(5)).toBe('5 people have built this')
  })
})
