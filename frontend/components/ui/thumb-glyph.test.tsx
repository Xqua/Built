import { render } from '@testing-library/react'
import { ThumbGlyph } from './thumb-glyph'

const kinds = ['bracket', 'case', 'comb', 'hex', 'kicad', 'cam', 'cube', 'scad'] as const

describe('ThumbGlyph', () => {
  kinds.forEach((kind) => {
    it(`renders kind="${kind}" without throwing`, () => {
      const { container: c } = render(<ThumbGlyph kind={kind} />)
      expect(c.querySelector('svg')).toBeTruthy()
    })
  })
})
