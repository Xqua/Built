import { render } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { DialogModelBuilt } from './built'

function wrapper({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      {children}
    </QueryClientProvider>
  )
}

describe('DialogModelBuilt', () => {
  it('renders without throwing when closed', () => {
    const { container } = render(
      <DialogModelBuilt
        open={false}
        onOpenChange={() => {}}
        authorUsername="leo"
        modelSlug="bracket"
        token="tok"
        builderUsername="alice"
      />,
      { wrapper }
    )
    expect(container).toBeTruthy()
  })
})
