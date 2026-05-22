import { render, screen } from '@testing-library/react'
import { CardModelLineageNode } from './lineage-node'

describe('CardModelLineageNode', () => {
  it('renders without throwing', () => {
    render(<CardModelLineageNode title="Bracket" role="current" />)
    expect(screen.getByText('Bracket')).toBeInTheDocument()
  })
})
