import { render, screen } from '@testing-library/react'
import { CardModelDetailHeader } from './detail-header'

describe('CardModelDetailHeader', () => {
  it('renders without throwing', () => {
    const model = { name: 'Test Bracket', format: 'FCStd', license: 'CC-BY-SA-4.0' }
    const actor = { username: 'leo', display_name: 'Leo' }
    render(<CardModelDetailHeader model={model} actor={actor} />)
    expect(screen.getByText('Test Bracket')).toBeInTheDocument()
  })
})
