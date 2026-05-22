import { render, screen } from '@testing-library/react'
import { CollectionModelRow, CollectionModelRowSkeleton } from '../collection-row'
import type { CollectionModelItem } from '@/lib/sdk'

const item: CollectionModelItem = {
  position: 1,
  slug: 'corner-bracket',
  name: 'Corner Bracket',
  actorUsername: 'leo',
  thumbnailUrl: null,
  tags: ['2020-extrusion', 'm5'],
  license: 'CC-BY-SA-4.0',
  buildCount: 42,
  pinCount: 7,
  curatorNote: 'The cornerstone — start here.',
}

describe('CollectionModelRow', () => {
  it('renders model title and author', () => {
    render(<CollectionModelRow item={item} />)
    expect(screen.getByText('Corner Bracket')).toBeInTheDocument()
    expect(screen.getByText('@leo')).toBeInTheDocument()
  })

  it('renders curator note when present', () => {
    render(<CollectionModelRow item={item} />)
    expect(screen.getByText(/The cornerstone/)).toBeInTheDocument()
  })

  it('renders tags', () => {
    render(<CollectionModelRow item={item} />)
    expect(screen.getByText('#2020-extrusion')).toBeInTheDocument()
  })

  it('renders open link', () => {
    render(<CollectionModelRow item={item} />)
    expect(screen.getByText('Open →')).toBeInTheDocument()
  })

  it('renders skeleton without crashing', () => {
    const { container } = render(<CollectionModelRowSkeleton />)
    expect(container.firstChild).toBeInTheDocument()
  })
})
