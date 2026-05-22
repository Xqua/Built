import { render } from '@testing-library/react'
import { CardActivityPost } from './post-card'

describe('CardActivityPost', () => {
  it('renders without throwing', () => {
    const { container } = render(<CardActivityPost kind="buildActivity" handle="@leo" />)
    expect(container.firstChild).toBeInTheDocument()
  })
})
