import { render, screen } from '@testing-library/react'
import { CardActivityBuild } from './build-card'

describe('CardActivityBuild', () => {
  it('renders without throwing', () => {
    render(<CardActivityBuild handle="@leo" />)
    expect(screen.getByText('@leo')).toBeInTheDocument()
  })
})
