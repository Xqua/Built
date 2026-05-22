import { render, screen } from '@testing-library/react'
import { Eyebrow } from './eyebrow'

describe('Eyebrow', () => {
  it('renders without throwing', () => {
    render(<Eyebrow>Label</Eyebrow>)
    expect(screen.getByText('Label')).toBeDefined()
  })

  it('renders with custom element via as prop', () => {
    render(<Eyebrow as="h2">Heading</Eyebrow>)
    expect(screen.getByText('Heading')).toBeDefined()
  })
})
