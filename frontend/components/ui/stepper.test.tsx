import { render, screen } from '@testing-library/react'
import { Stepper } from './stepper'

describe('Stepper', () => {
  it('renders all step labels without throwing', () => {
    render(<Stepper steps={['Details', 'Files', 'Publish']} active={0} />)
    expect(screen.getByText('Details')).toBeDefined()
    expect(screen.getByText('Files')).toBeDefined()
    expect(screen.getByText('Publish')).toBeDefined()
  })

  it('renders with active step set', () => {
    render(<Stepper steps={['Step 1', 'Step 2']} active={1} />)
    expect(screen.getByText('Step 1')).toBeDefined()
    expect(screen.getByText('Step 2')).toBeDefined()
  })
})
