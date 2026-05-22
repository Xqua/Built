import { render } from '@testing-library/react'
import { CardSettingsInstanceRow } from './instance-row'
describe('CardSettingsInstanceRow', () => {
  it('renders without throwing', () => {
    const { container } = render(
      <table><tbody>
        <CardSettingsInstanceRow host="mastodon.social" trust="standard" />
      </tbody></table>
    )
    expect(container.firstChild).toBeTruthy()
  })
})
