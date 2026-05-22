import { render, screen } from '@testing-library/react'
import { CardActivityRow } from './activity-row'

describe('CardActivityRow', () => {
  it('renders without throwing', () => {
    render(<CardActivityRow kind="buildActivity" text="built a bracket" />)
    expect(screen.getByText('built a bracket')).toBeInTheDocument()
  })
})
