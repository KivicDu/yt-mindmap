import { useTheme } from '../context/ThemeContext'
import type { PaletteChoice } from '../context/ThemeContext'
import './PaletteSelect.css'

const PALETTES: Array<{ value: PaletteChoice; label: string }> = [
  { value: 'sage', label: 'Sage & paper' },
  { value: 'slate', label: 'Slate & navy' },
  { value: 'terracotta', label: 'Sand & terracotta' },
]

function isPaletteChoice(value: string): value is PaletteChoice {
  return value === 'sage' || value === 'slate' || value === 'terracotta'
}

function PaletteSelect({
  label = 'Color palette',
  paletteLabels,
}: {
  label?: string
  paletteLabels?: Partial<Record<PaletteChoice, string>>
}) {
  const { palette, setPalette } = useTheme()

  return (
    <label className="palette-select">
      <span className="sr-only">{label}</span>
      <select
        aria-label={label}
        value={palette}
        onChange={(event) => {
          if (isPaletteChoice(event.target.value)) setPalette(event.target.value)
        }}
      >
        {PALETTES.map((option) => (
          <option key={option.value} value={option.value}>
            {paletteLabels?.[option.value] ?? option.label}
          </option>
        ))}
      </select>
    </label>
  )
}

export default PaletteSelect
