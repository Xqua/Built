import { render } from '@testing-library/react'
import { FormModelComment } from './comment'

describe('FormModelComment', () => {
  it('renders without throwing', () => {
    const { container } = render(<FormModelComment onSubmit={async () => {}} />)
    expect(container.firstChild).toBeTruthy()
  })
})
