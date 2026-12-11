/*! Icons from Tabler Icons 3.57.0, https://tabler.io/icons. MIT License, Copyright (c) 2020-2026 Paweł Kuna */

const ICON = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: false }

const icon = (paths) => function TablerIcon() {
  return <svg {...ICON}>{paths.map((d) => <path key={d} d={d} />)}</svg>
}

export const LayoutListIcon = icon([
  'M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v2a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -2',
  'M4 16a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v2a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -2'
])

export const FocusCenteredIcon = icon([
  'M11 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0',
  'M4 8v-2a2 2 0 0 1 2 -2h2',
  'M4 16v2a2 2 0 0 0 2 2h2',
  'M16 4h2a2 2 0 0 1 2 2v2',
  'M16 20h2a2 2 0 0 0 2 -2v-2'
])

export const ArrowLeftIcon = icon(['M5 12l14 0', 'M5 12l6 6', 'M5 12l6 -6'])
export const ArrowRightIcon = icon(['M5 12l14 0', 'M13 18l6 -6', 'M13 6l6 6'])
export const CheckIcon = icon(['M5 12l5 5l10 -10'])
