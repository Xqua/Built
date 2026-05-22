import { render } from '@testing-library/react'
import { SheetNavMobile } from './mobile'

describe('SheetNavMobile', () => {
  it('renders without throwing', () => {
    const { container } = render(<SheetNavMobile isSignedIn={false} />)
    expect(container.firstChild).toBeTruthy()
  })

  it('renders signed-in state without throwing', () => {
    const { container } = render(<SheetNavMobile isSignedIn username="leo" />)
    expect(container.firstChild).toBeTruthy()
  })
})
