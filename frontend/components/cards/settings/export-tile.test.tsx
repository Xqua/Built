import { render, screen } from '@testing-library/react'
import { CardSettingsExportTile } from './export-tile'
describe('CardSettingsExportTile', () => {
  it('renders without throwing', () => {
    render(<CardSettingsExportTile title="Full archive" />)
    expect(screen.getByText('Full archive')).toBeDefined()
  })
})
