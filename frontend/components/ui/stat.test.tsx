import { render, screen } from '@testing-library/react'
import { Stat, StatGrid } from './stat'

describe('Stat', () => {
  it('renders value and label without throwing', () => {
    render(<Stat value="42" label="builds" />)
    expect(screen.getByText('42')).toBeDefined()
    expect(screen.getByText('builds')).toBeDefined()
  })
})

describe('StatGrid', () => {
  it('renders children without throwing', () => {
    render(
      <StatGrid>
        <Stat value="1" label="models" />
      </StatGrid>
    )
    expect(screen.getByText('1')).toBeDefined()
  })
})
