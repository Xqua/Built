import { render } from '@testing-library/react'
import { PhotoAddCell } from './photo-cell'
describe('PhotoAddCell', () => {
  it('renders without throwing', () => {
    const { container } = render(<PhotoAddCell />)
    expect(container.firstChild).toBeTruthy()
  })
})
