import { render, screen } from '@testing-library/react'
import { SearchInput } from './search-input'

describe('SearchInput', () => {
  it('renders without throwing', () => {
    render(<SearchInput placeholder="Search" />)
    expect(screen.getByPlaceholderText('Search')).toBeDefined()
  })

  it('renders keycap hint by default', () => {
    render(<SearchInput />)
    expect(screen.getByText('⌘K')).toBeDefined()
  })

  it('renders without keycap when keycap is false', () => {
    render(<SearchInput keycap={false} />)
    expect(screen.queryByText('⌘K')).toBeNull()
  })
})
