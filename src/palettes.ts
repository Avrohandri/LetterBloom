export interface Palette {
  name: string
  bg: string
  flower: string
  stem: string
  line: string
  type: string
  core: string
  /** Lavender spike and its open florets. */
  lav: string
  lavHi: string
  /** Jasmine petals, bud tips, flower centre, petal edge. */
  jas: string
  jasBud: string
  jasCore: string
  jasEdge: string
}

export const PALETTES: Palette[] = [
  { name: 'Ember', bg: '#1C1C1B', flower: '#D9603A', stem: '#A8A08A', line: '#FFD0B8', type: '#F4EFE6', core: '#0E0B0A',
    lav: '#9C82D6', lavHi: '#CDBBF4', jas: '#F7F2E8', jasBud: '#E9AFBC', jasCore: '#E2B84F', jasEdge: '#1C1C1B' },
  { name: 'Night', bg: '#0A1520', flower: '#F2502E', stem: '#6F8E9E', line: '#FFC2AE', type: '#FFFFFF', core: '#05080C',
    lav: '#9282E2', lavHi: '#C8BDFF', jas: '#F4F6FA', jasBud: '#F0B2C4', jasCore: '#E8C25A', jasEdge: '#0A1520' },
  { name: 'Soft', bg: '#181F2C', flower: '#EB6F70', stem: '#8AA6A3', line: '#FFD6D2', type: '#FFFFFF', core: '#0B0E15',
    lav: '#A18BE6', lavHi: '#D2C5FA', jas: '#F6F4F0', jasBud: '#F2B7C2', jasCore: '#E6C066', jasEdge: '#181F2C' },
  { name: 'Field', bg: '#22301F', flower: '#E8643C', stem: '#B9C79A', line: '#FFD8C2', type: '#F6F1E6', core: '#0F160E',
    lav: '#A68CDB', lavHi: '#D5C7F4', jas: '#F8F5EC', jasBud: '#EFB5B9', jasCore: '#E4C25A', jasEdge: '#22301F' },
  { name: 'Dusk', bg: '#2A1E2E', flower: '#F07A5A', stem: '#B49AB8', line: '#FFD9CC', type: '#FFF4EE', core: '#140D16',
    lav: '#B39CF0', lavHi: '#DED2FF', jas: '#FBF4EE', jasBud: '#F2B4C0', jasCore: '#E9C46A', jasEdge: '#2A1E2E' },
  { name: 'Clay', bg: '#3A2A22', flower: '#F28C5B', stem: '#C9B79C', line: '#FFE0CC', type: '#FFF6EC', core: '#1C130E',
    lav: '#A993E6', lavHi: '#D8CCF8', jas: '#FBF5EC', jasBud: '#F2BBB4', jasCore: '#E8C25E', jasEdge: '#3A2A22' },
  { name: 'Linen', bg: '#F1EBE0', flower: '#D9472B', stem: '#5E6B4E', line: '#FFD3C2', type: '#1E1B18', core: '#1E1B18',
    lav: '#7656B8', lavHi: '#A98CE2', jas: '#FFFFFF', jasBud: '#E596AB', jasCore: '#D29E26', jasEdge: '#9C927F' },
  { name: 'Butter', bg: '#F6E7B8', flower: '#D8432C', stem: '#4F6B3A', line: '#FFCDB8', type: '#241D14', core: '#241D14',
    lav: '#6E4FB0', lavHi: '#9E82DC', jas: '#FFFFFF', jasBud: '#E28DA6', jasCore: '#C38E16', jasEdge: '#A09170' },
  { name: 'Blush', bg: '#F4D6D0', flower: '#C83A30', stem: '#6E7F5C', line: '#FFE1DA', type: '#2A1A18', core: '#2A1A18',
    lav: '#6A4AA6', lavHi: '#9A7BD4', jas: '#FFFFFF', jasBud: '#D7738D', jasCore: '#C38E16', jasEdge: '#A88A84' },
  { name: 'Mono', bg: '#0B0B0C', flower: '#E9E4DA', stem: '#6B6B6B', line: '#0B0B0C', type: '#FFFFFF', core: '#0B0B0C',
    lav: '#9C9AA8', lavHi: '#D6D4DE', jas: '#F2EFE8', jasBud: '#B5B1AA', jasCore: '#8A8A8A', jasEdge: '#0B0B0C' },
]

/** Light palette: red channel of the background above 140. */
export function isLight(p: Palette): boolean {
  return parseInt(p.bg.slice(1, 3), 16) > 140
}
