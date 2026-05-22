import { render } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ButtonModelPin } from './pin'

function wrapper({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      {children}
    </QueryClientProvider>
  )
}

describe('ButtonModelPin', () => {
  it('renders without throwing when unauthenticated', () => {
    const { container } = render(
      <ButtonModelPin authorUsername="leo" modelSlug="bracket" pinCount={0} token={undefined} />,
      { wrapper }
    )
    expect(container.firstChild).toBeTruthy()
  })

  it('renders with token without throwing', () => {
    const { container } = render(
      <ButtonModelPin authorUsername="leo" modelSlug="bracket" pinCount={3} token="tok" />,
      { wrapper }
    )
    expect(container.firstChild).toBeTruthy()
  })
})
