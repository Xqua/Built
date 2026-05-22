import { render, screen } from '@testing-library/react'
import { CardActorHeader } from './header'

describe('CardActorHeader', () => {
  it('renders without throwing', () => {
    render(<CardActorHeader name="Leo" />)
    expect(screen.getByText('Leo')).toBeInTheDocument()
  })
})
