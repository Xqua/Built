import { render, screen } from '@testing-library/react'
import { FilterGroup, FilterRow } from './filters'
describe('FilterGroup', () => {
  it('renders without throwing', () => {
    render(<FilterGroup label="Format"><FilterRow label="FCStd" /></FilterGroup>)
    expect(screen.getByText('Format')).toBeDefined()
  })
})
