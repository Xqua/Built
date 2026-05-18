import { ROUTES } from '../constants'

describe('ROUTES', () => {
  it('generates correct actor profile URL', () => {
    expect(ROUTES.actorProfile('leo')).toBe('/@leo')
  })
  it('generates correct model detail URL', () => {
    expect(ROUTES.modelDetail('leo', 'bracket')).toBe('/@leo/bracket')
  })
})
