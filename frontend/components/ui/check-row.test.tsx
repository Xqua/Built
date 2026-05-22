import { render, screen } from '@testing-library/react'
import { CheckRow } from './check-row'

describe('CheckRow', () => {
  it('renders text without throwing', () => {
    render(<CheckRow text="All checks passed" />)
    expect(screen.getByText('All checks passed')).toBeDefined()
  })

  it('renders warn state without throwing', () => {
    render(<CheckRow state="warn" text="Warning message" />)
    expect(screen.getByText('Warning message')).toBeDefined()
  })

  it('renders info state without throwing', () => {
    render(<CheckRow state="info" text="Info message" />)
    expect(screen.getByText('Info message')).toBeDefined()
  })
})
