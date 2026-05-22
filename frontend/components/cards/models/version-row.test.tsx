import { render, screen } from '@testing-library/react'
import { CardModelVersionRow } from './version-row'
describe('CardModelVersionRow', () => {
  it('renders without throwing', () => {
    render(<CardModelVersionRow tag="v1.0.0" note="Initial release" date="2024-01-01" />)
    expect(screen.getByText('v1.0.0')).toBeDefined()
  })
})
