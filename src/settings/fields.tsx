// Inputs bound to one setting. A plain controlled input (value={settings.x}, onChange → setSetting) loses
// keystrokes and moves the caret: the new value comes back from IndexedDB (useLiveQuery) only after the
// write, and React resets the input to the old value in between (typing "abc" quickly could leave "c").
// These inputs show what is typed (a draft) while they have the focus and write every change through;
// after leaving the field they show the stored value again.

import { useState, type InputHTMLAttributes } from 'react'
import { setSetting, useSettings, type AppSettings } from './settings'

/** keys whose value is exactly T (not a union of literals like deeplMode, which a free input must not write) */
type KeysOf<T> = {
  [K in keyof AppSettings]: AppSettings[K] extends T ? (T extends AppSettings[K] ? K : never) : never
}[keyof AppSettings]
export type TextSettingKey = KeysOf<string>
export type NumberSettingKey = KeysOf<number>

type InputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'name' | 'value' | 'defaultValue' | 'onChange' | 'onBlur' | 'type' | 'min' | 'max'
>

export function SettingText({
  name,
  type = 'text',
  ...rest
}: { name: TextSettingKey; type?: 'text' | 'password' } & InputProps) {
  const stored = useSettings()[name]
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <input
      {...rest}
      type={type}
      value={draft ?? stored}
      onChange={e => {
        setDraft(e.target.value)
        void setSetting(name, e.target.value)
      }}
      onBlur={() => setDraft(null)}
    />
  )
}

/** The number to store for what is in a number field, or undefined while it is no number (empty, "-"). */
export function parseNumberSetting(raw: string, min: number, max: number): number | undefined {
  if (raw.trim() === '') return undefined
  const n = Number(raw)
  if (!Number.isFinite(n)) return undefined
  return Math.min(max, Math.max(min, Math.round(n)))
}

/**
 * Whole number between min and max. The field may be empty or out of range while typing (clear it, type
 * "30"); every valid value is stored clamped, and leaving the field shows the stored one.
 */
export function SettingNumber({ name, min, max, ...rest }: { name: NumberSettingKey; min: number; max: number } & InputProps) {
  const stored = useSettings()[name]
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <input
      inputMode="numeric"
      {...rest}
      type="number"
      min={min}
      max={max}
      value={draft ?? String(Math.min(max, Math.max(min, stored)))}
      onChange={e => {
        setDraft(e.target.value)
        const n = parseNumberSetting(e.target.value, min, max)
        if (n !== undefined) void setSetting(name, n)
      }}
      onBlur={() => setDraft(null)}
    />
  )
}
