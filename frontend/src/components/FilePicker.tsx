import { useRef } from 'react'
import type { RefObject } from 'react'

type Props = {
  inputRef?: RefObject<HTMLInputElement>
  accept?: string
  disabled?: boolean
  label?: string
  onChange: (file: File | null) => void
}

export default function FilePicker({ inputRef, accept, disabled, label = 'Choose File', onChange }: Props) {
  const localRef = useRef<HTMLInputElement>(null)

  const setRef = (el: HTMLInputElement | null) => {
    localRef.current = el
    if (inputRef) (inputRef as { current: HTMLInputElement | null }).current = el
  }

  return (
    <div className="file-picker">
      <input
        ref={setRef}
        className="file-picker-input"
        type="file"
        accept={accept}
        disabled={disabled}
        onChange={(e) => onChange(e.target.files?.[0] || null)}
      />
      <button
        type="button"
        className="btn btn-secondary btn-small"
        disabled={disabled}
        onClick={() => localRef.current?.click()}
      >
        {label}
      </button>
    </div>
  )
}
