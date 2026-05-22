import { render } from '@testing-library/react'
import { DimList, DimRow } from './dim-row'
describe('DimList', () => {
  it('renders without throwing', () => {
    const { container } = render(<DimList><DimRow label="Width">80 mm</DimRow></DimList>)
    expect(container.firstChild).toBeTruthy()
  })
})
