import { render } from '@testing-library/react'
import { ProfileLink } from './links'
describe('ProfileLink', () => {
  it('renders without throwing', () => {
    const { container } = render(<ProfileLink label="built.club" href="#" />)
    expect(container.firstChild).toBeTruthy()
  })
})
