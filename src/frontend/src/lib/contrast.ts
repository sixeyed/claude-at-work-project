/** The WCAG 2.x relative luminance of a `#rrggbb` colour (either case). */
function luminance(hex: string): number {
  const channel = (offset: number) => {
    const value = parseInt(hex.slice(1 + offset, 3 + offset), 16) / 255
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4)
}

/** WCAG 2.x contrast ratio, 1 to 21, the same whichever colour is first. */
export function contrastRatio(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

const INK = '#121212'
const WHITE = '#ffffff'

/** Whichever of ink and white reads better on `background` — for text over a data colour. */
export function textOn(background: string): typeof INK | typeof WHITE {
  return contrastRatio(INK, background) >= contrastRatio(WHITE, background) ? INK : WHITE
}
