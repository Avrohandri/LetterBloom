export interface Palette {
  name: string
  bg: string
  flower: string
  stem: string
  line: string
  type: string
  core: string
}

export const PALETTES: Palette[] = [
  { name: 'Ember', bg: '#1C1C1B', flower: '#D9603A', stem: '#A8A08A', line: '#FFD0B8', type: '#F4EFE6', core: '#0E0B0A' },
  { name: 'Night', bg: '#0A1520', flower: '#F2502E', stem: '#6F8E9E', line: '#FFC2AE', type: '#FFFFFF', core: '#05080C' },
  { name: 'Soft', bg: '#181F2C', flower: '#EB6F70', stem: '#8AA6A3', line: '#FFD6D2', type: '#FFFFFF', core: '#0B0E15' },
  { name: 'Field', bg: '#22301F', flower: '#E8643C', stem: '#B9C79A', line: '#FFD8C2', type: '#F6F1E6', core: '#0F160E' },
  { name: 'Dusk', bg: '#2A1E2E', flower: '#F07A5A', stem: '#B49AB8', line: '#FFD9CC', type: '#FFF4EE', core: '#140D16' },
  { name: 'Clay', bg: '#3A2A22', flower: '#F28C5B', stem: '#C9B79C', line: '#FFE0CC', type: '#FFF6EC', core: '#1C130E' },
  { name: 'Linen', bg: '#F1EBE0', flower: '#D9472B', stem: '#5E6B4E', line: '#FFD3C2', type: '#1E1B18', core: '#1E1B18' },
  { name: 'Butter', bg: '#F6E7B8', flower: '#D8432C', stem: '#4F6B3A', line: '#FFCDB8', type: '#241D14', core: '#241D14' },
  { name: 'Blush', bg: '#F4D6D0', flower: '#C83A30', stem: '#6E7F5C', line: '#FFE1DA', type: '#2A1A18', core: '#2A1A18' },
  { name: 'Mono', bg: '#0B0B0C', flower: '#E9E4DA', stem: '#6B6B6B', line: '#0B0B0C', type: '#FFFFFF', core: '#0B0B0C' },
]

/** Light palette: red channel of the background above 140. */
export function isLight(p: Palette): boolean {
  return parseInt(p.bg.slice(1, 3), 16) > 140
}
