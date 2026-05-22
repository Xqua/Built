import { render, screen } from '@testing-library/react'
import { CardActorIntent } from './intent'
describe('CardActorIntent', () => {
  it('renders without throwing', () => {
    render(<CardActorIntent title="Design" description="I design models" />)
    expect(screen.getByText('Design')).toBeDefined()
  })
})
