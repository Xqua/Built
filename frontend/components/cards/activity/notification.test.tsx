import { render, screen } from '@testing-library/react'
import { CardActivityNotification } from './notification'

describe('CardActivityNotification', () => {
  it('renders without throwing', () => {
    render(<CardActivityNotification kind="build" verb="built your model" />)
    expect(screen.getByText('built your model')).toBeInTheDocument()
  })
})
