import { render } from '@testing-library/react'
import { TabsActorProfile } from './profile'

describe('TabsActorProfile', () => {
  it('renders without throwing with empty data', () => {
    const { container } = render(
      <TabsActorProfile
        username="leo"
        models={[]}
        buildActivities={[]}
        pinnedModels={[]}
      />
    )
    expect(container.firstChild).toBeTruthy()
  })
})
