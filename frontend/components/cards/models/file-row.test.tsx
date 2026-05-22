import { render, screen } from '@testing-library/react'
import { CardModelFileRow } from './file-row'
describe('CardModelFileRow', () => {
  it('renders without throwing', () => {
    render(<CardModelFileRow name="bracket.FCStd" />)
    expect(screen.getByText('bracket.FCStd')).toBeDefined()
  })
})
