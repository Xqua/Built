import { render } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ButtonActorFollow } from './follow'

function wrapper({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      {children}
    </QueryClientProvider>
  )
}

describe('ButtonActorFollow', () => {
  it('renders without throwing when unauthenticated', () => {
    const { container } = render(
      <ButtonActorFollow targetUsername="leo" targetActorUrl="http://built.local/users/leo" isFollowing={false} token={undefined} />,
      { wrapper }
    )
    expect(container.firstChild).toBeTruthy()
  })

  it('renders following state without throwing', () => {
    const { container } = render(
      <ButtonActorFollow targetUsername="leo" targetActorUrl="http://built.local/users/leo" isFollowing token="tok" />,
      { wrapper }
    )
    expect(container.firstChild).toBeTruthy()
  })
})
