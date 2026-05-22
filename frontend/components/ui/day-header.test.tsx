import { render, screen } from '@testing-library/react'
import { DayHeader } from './day-header'

describe('DayHeader', () => {
  it('renders label without throwing', () => {
    render(<DayHeader label="Today" />)
    expect(screen.getByText('Today')).toBeDefined()
  })
})
