import { NORWOOD } from '../face/measure'

// Head from above, nose at the top. The dark area is hair.
const HAIR = [
  'M14 26C16 14 24 11 32 11S48 14 50 26C54 46 46 62 32 62S10 46 14 26Z',
  'M14 28C17 22 20 21 24 17C28 15 36 15 40 17C44 21 47 22 50 28C54 46 46 62 32 62S10 46 14 28Z',
  'M13 34C18 32 21 30 24 21C28 16 36 16 40 21C43 30 46 32 51 34C53 48 46 62 32 62S11 48 13 34Z',
  'M12 38C20 37 22 34 26 26C30 23 34 23 38 26C42 34 44 37 52 38C53 50 46 62 32 62S11 50 12 38ZM32 44A7 7 0 1 0 32 58A7 7 0 1 0 32 44Z',
  'M12 38C19 40 20 38 24 34C28 32 36 32 40 34C44 38 45 40 52 38C53 50 46 62 32 62S11 50 12 38ZM32 38A11 10 0 1 0 32 58A11 10 0 1 0 32 38Z',
  'M12 36C17 40 18 42 19 47C21 54 26 57 32 57S43 54 45 47C46 42 47 40 52 36C53 50 46 63 32 63S11 50 12 36Z',
  'M11 42C14 46 15 49 17 53C21 59 26 60 32 60S43 59 47 53C49 49 50 46 53 42C52 54 45 64 32 64S12 54 11 42Z',
]

export function HairPicker({ value, onChange }: { value: number | null; onChange: (stage: number | null) => void }) {
  return (
    <fieldset className="hair">
      <legend>Which one looks most like your hair?</legend>
      {NORWOOD.map((item, index) => (
        <label key={item.stage}>
          <input type="radio" name="hair" checked={value === index} onChange={() => onChange(index)} />
          <svg viewBox="0 0 64 70" aria-hidden="true">
            <path className="head" d="M32 4l4 5C48 11 54 22 54 36C54 54 46 66 32 66S10 54 10 36C10 22 16 11 28 9Z" />
            <path className="grown" fillRule="evenodd" d={HAIR[index]} />
          </svg>
          <span><b>{item.stage}</b> {item.label}</span>
        </label>
      ))}
      <label className="skip"><input type="radio" name="hair" checked={value === null} onChange={() => onChange(null)} /><span>Leave hair out of the score</span></label>
    </fieldset>
  )
}
