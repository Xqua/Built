import { render, screen } from '@testing-library/react'
import { CardActorSuggestion } from './suggestion'

describe('CardActorSuggestion', () => {
  it('renders without throwing', () => {
    render(<CardActorSuggestion name="Leo" handle="@leo" />)
    expect(screen.getByText('Leo')).toBeInTheDocument()
  })
})
