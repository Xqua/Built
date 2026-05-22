import { render, screen } from '@testing-library/react'
import { CardModelChip } from './chip'

describe('CardModelChip', () => {
  it('renders without throwing', () => {
    render(<CardModelChip title="Bracket" />)
    expect(screen.getByText('Bracket')).toBeInTheDocument()
  })
})
