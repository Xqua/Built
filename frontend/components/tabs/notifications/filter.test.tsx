import { render } from '@testing-library/react'
import { Tabs } from '@/components/ui/tabs'
import { TabsNotificationFilter } from './filter'

describe('TabsNotificationFilter', () => {
  it('renders without throwing', () => {
    const { container } = render(
      <Tabs value="all" onValueChange={() => {}}>
        <TabsNotificationFilter value="all" onValueChange={() => {}} />
      </Tabs>
    )
    expect(container.firstChild).toBeTruthy()
  })
})
