import { render, screen } from '@testing-library/react'
import { TagChip, AppliedChip, SearchScopeChip } from './filter-chip'

describe('TagChip', () => {
  it('renders label without throwing', () => {
    render(<TagChip label="FreeCAD" />)
    expect(screen.getByText('FreeCAD')).toBeDefined()
  })

  it('renders children without throwing', () => {
    render(<TagChip>OpenSCAD</TagChip>)
    expect(screen.getByText('OpenSCAD')).toBeDefined()
  })
})

describe('AppliedChip', () => {
  it('renders label without throwing', () => {
    render(<AppliedChip label="FreeCAD" />)
    expect(screen.getByText('FreeCAD')).toBeDefined()
  })

  it('has remove button', () => {
    render(<AppliedChip label="FreeCAD" />)
    expect(screen.getByRole('button', { name: 'Remove filter' })).toBeDefined()
  })
})

describe('SearchScopeChip', () => {
  it('renders children without throwing', () => {
    render(<SearchScopeChip>Models</SearchScopeChip>)
    expect(screen.getByText('Models')).toBeDefined()
  })
})
