import { render, screen } from '@testing-library/react'
import { CardBuildActivity, type BuildItem } from './build'

describe('CardBuildActivity', () => {
  it('renders without throwing', () => {
    const build: BuildItem = {
      id: '1',
      builder_id: 'u1',
      builder_username: 'leo',
      material: null,
      machine: null,
      notes: null,
      photo_url: null,
      created_at: new Date().toISOString(),
    }
    render(<CardBuildActivity build={build} />)
    expect(screen.getByText(/@leo/)).toBeInTheDocument()
  })
})
