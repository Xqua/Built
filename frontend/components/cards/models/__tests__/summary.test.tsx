import { render, screen } from '@testing-library/react'
import { CardModelSummary, CardModelSummarySkeleton } from '../summary'

describe('CardModelSummary', () => {
  it('renders without crashing with minimal props', () => {
    render(<CardModelSummary model={{ name: 'Test Bracket', author: 'leo', license: 'CC-BY-SA-4.0', format: 'FCStd', build_count: 3, url: 'http://a.built.local/users/leo/test-bracket' } as any} />)
    expect(screen.getByText('Test Bracket')).toBeInTheDocument()
    expect(screen.getByText('3 people have built this')).toBeInTheDocument()
  })

  it('shows skeleton without crashing', () => {
    const { container } = render(<CardModelSummarySkeleton />)
    expect(container.firstChild).toBeInTheDocument()
  })
})
