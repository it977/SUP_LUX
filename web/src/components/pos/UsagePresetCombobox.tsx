import { Check, ChevronDown, Plus, Search, Sparkles } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'

import { cn } from '@/lib/utils'

export type UsagePresetOption = {
  id: string
  instruction_text: string
}

type UsagePresetComboboxProps = {
  value: string
  presets: UsagePresetOption[]
  onChange: (value: string) => void
  onCreatePreset?: (value: string) => Promise<void> | void
  isCreating?: boolean
  placeholder?: string
}

export function UsagePresetCombobox({
  value,
  presets,
  onChange,
  onCreatePreset,
  isCreating = false,
  placeholder = 'Search or type usage instructions',
}: UsagePresetComboboxProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [query, setQuery] = useState(value)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setQuery(value)
  }, [value])

  useEffect(() => {
    function handlePointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }

    document.addEventListener('mousedown', handlePointerDown)
    return () => document.removeEventListener('mousedown', handlePointerDown)
  }, [])

  const normalizedQuery = query.trim().toLowerCase()
  const exactMatch = presets.some((preset) => preset.instruction_text.trim().toLowerCase() === normalizedQuery)
  const filteredPresets = useMemo(
    () => presets.filter((preset) => preset.instruction_text.toLowerCase().includes(normalizedQuery)).slice(0, 8),
    [normalizedQuery, presets],
  )

  return (
    <div ref={rootRef} className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={query}
          onFocus={() => setIsOpen(true)}
          onChange={(event) => {
            const nextValue = event.target.value
            setQuery(nextValue)
            onChange(nextValue)
            setIsOpen(true)
          }}
          className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-10 text-[13px] text-slate-900 outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
          placeholder={placeholder}
        />
        <button
          type="button"
          onClick={() => setIsOpen((current) => !current)}
          className="absolute right-2 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
        >
          <ChevronDown className="h-4 w-4" />
        </button>
      </div>

      {isOpen ? (
        <div className="absolute z-30 mt-2 w-full rounded-2xl border border-slate-200 bg-white p-2 shadow-xl">
          <div className="max-h-64 space-y-1 overflow-y-auto">
            {normalizedQuery && !exactMatch ? (
              <>
                <button
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    onChange(query)
                    setIsOpen(false)
                  }}
                  className="flex w-full items-start gap-3 rounded-xl px-3 py-2 text-left transition hover:bg-blue-50"
                >
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-blue-700">
                    <Sparkles className="h-3.5 w-3.5" />
                  </div>
                  <div>
                    <div className="text-[13px] font-semibold text-slate-900">Use custom instruction</div>
                    <div className="mt-0.5 text-[11px] text-slate-500">{query}</div>
                  </div>
                </button>

                {onCreatePreset ? (
                  <button
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      void onCreatePreset(query)
                    }}
                    disabled={isCreating}
                    className="flex w-full items-start gap-3 rounded-xl px-3 py-2 text-left transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700">
                      <Plus className="h-3.5 w-3.5" />
                    </div>
                    <div>
                      <div className="text-[13px] font-semibold text-slate-900">Create new preset</div>
                      <div className="mt-0.5 text-[11px] text-slate-500">Save this instruction for future sales</div>
                    </div>
                  </button>
                ) : null}
              </>
            ) : null}

            {filteredPresets.length > 0 ? (
              filteredPresets.map((preset) => {
                const isSelected = preset.instruction_text === value

                return (
                  <button
                    key={preset.id}
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      onChange(preset.instruction_text)
                      setQuery(preset.instruction_text)
                      setIsOpen(false)
                    }}
                    className={cn(
                      'flex w-full items-start justify-between gap-3 rounded-xl px-3 py-2 text-left transition',
                      isSelected ? 'bg-blue-50 text-blue-900' : 'hover:bg-slate-50',
                    )}
                  >
                    <div className="text-[12px] leading-5 text-inherit">{preset.instruction_text}</div>
                    {isSelected ? <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : null}
                  </button>
                )
              })
            ) : (
              <div className="rounded-xl px-3 py-4 text-center text-[12px] text-slate-400">
                No preset matches your search.
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}