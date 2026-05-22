import { render, screen } from '@testing-library/react'
import { Field } from './field'

describe('Field', () => {
  it('renders label and children without throwing', () => {
    render(
      <Field label="Title">
        <input type="text" />
      </Field>
    )
    expect(screen.getByText('Title')).toBeDefined()
  })

  it('renders inline variant without throwing', () => {
    render(
      <Field label="Name" inline>
        <input type="text" />
      </Field>
    )
    expect(screen.getByText('Name')).toBeDefined()
  })
})
