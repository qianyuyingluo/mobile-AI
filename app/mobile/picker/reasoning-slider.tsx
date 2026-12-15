import { useId, useRef, useState, useSyncExternalStore, type PointerEvent } from 'react'
import { createRoot } from 'react-dom/client'
import './reasoning-slider.css'

const copy = {
  title: '推理强度', reset: '恢复默认推理等级', default: '默认',
  levels: { off: '关闭', none: '关闭', minimal: '最低', low: '低', medium: '中', high: '高', xhigh: '极高', max: '最高' } as Record<string, string>,
}

const namesKey = 'mobile-ai.reasoning-names.v1'
function readNames(): Record<string, string> {
  try {
    const value = JSON.parse(localStorage.getItem(namesKey) ?? '{}')
    return value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].trim().length > 0)) : {}
  } catch { return {} /* Missing or invalid local preferences use catalog labels. */ }
}
let names = readNames()
const listeners = new Set<() => void>()
export const subscribeReasoningNames = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
function notifyNames() { for (const listener of listeners) listener() }
window.addEventListener('storage', event => {
  if (event.key === namesKey || event.key === null) { names = readNames(); notifyNames() }
})
/** Local display names never replace the provider's reasoning parameter. */
export function reasoningLabel(id: string, fallback = id) {
  return names[id] ?? (id === '' ? copy.default : copy.levels[id] ?? fallback)
}
function useNames() { return useSyncExternalStore(subscribeReasoningNames, () => names) }

/** Edit the visible caption in the existing level column; wire values stay separate. */
export function ReasoningNameInput({ id, position, className, disabled }: {
  id: string; position: number; className: string; disabled: boolean;
}) {
  useNames()
  const [draft, setDraft] = useState<string | null>(null)
  const [error, setError] = useState('')
  function save() {
    if (draft === null) return
    const next = { ...names }
    const value = draft.trim()
    if (value) next[id] = value
    else delete next[id]
    try { localStorage.setItem(namesKey, JSON.stringify(next)) }
    catch { setError('名称保存失败，请检查存储空间后重试。'); return }
    names = next; notifyNames(); setDraft(null); setError('')
  }
  return <>
    <input type="text" className={className} disabled={disabled} maxLength={20}
      aria-label={`档位名称 ${position}`} title={`档位参数：${id}`} aria-invalid={!!error}
      value={draft ?? reasoningLabel(id)} placeholder={id}
      onChange={event => setDraft(event.target.value)} onBlur={save}
      onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.blur() } }} />
    {error && <span role="alert">{error}</span>}
  </>
}

type Choice = { id: string; name: string }
type SliderProps = {
  levels: readonly Choice[]; value: string; defaultValue: string; model: string;
  disabled: boolean; onChange: (value: string) => void;
}

/** Discrete provider levels keep their original wire values; only captions are localized. */
export function ReasoningSlider({ levels, value, defaultValue, model, disabled, onChange }: SliderProps) {
  useNames()
  const index = Math.max(0, levels.findIndex(level => level.id === value))
  const [preview, setPreview] = useState<number | null>(null)
  const rail = useRef<HTMLDivElement>(null)
  const last = levels.length - 1
  const progress = preview ?? index / Math.max(1, last)
  const nearest = Math.round(progress * last)
  function position(event: PointerEvent<HTMLInputElement>) {
    const { left, width } = rail.current!.getBoundingClientRect()
    return Math.max(0, Math.min(1, (event.clientX - left) / Math.max(1, width)))
  }
  const label = (level: Choice) => reasoningLabel(level.id, level.name)
  if (!levels.length) return null
  return <div className="reasoning-card" role="group" aria-label={copy.title}
    onKeyDown={event => { if (!['Escape', 'Tab'].includes(event.key)) event.stopPropagation() }}>
    <div className="reasoning-heading">
      <span aria-hidden="true" />
      <div className="reasoning-caption"><strong aria-live="polite" title={label(levels[nearest]!)}>{label(levels[nearest]!)}</strong><span title={model}>{model}</span></div>
      <button type="button" className="reasoning-reset" aria-label={copy.reset} title={copy.reset}
        disabled={disabled || value === defaultValue} onClick={() => onChange(defaultValue)}><svg width="18" height="18" aria-hidden="true"><use href="#dsw-icon-refresh-outline-regular" /></svg></button>
    </div>
    <div className="reasoning-track">
      <div className="reasoning-rail" aria-hidden="true" ref={rail}>
        <div className="reasoning-fill" style={{ width: progress * 100 + '%' }} />
        {levels.map((level, i) => <i key={level.id} className={i <= progress * last ? 'filled' : ''}
          style={{ left: i / Math.max(1, last) * 100 + '%' }} />)}
        <div className="reasoning-thumb" style={{ left: progress * 100 + '%' }} />
      </div>
      <input type="range" min="0" max={last} step="1" value={nearest}
        disabled={disabled || last === 0} aria-label={copy.title} aria-valuetext={label(levels[nearest]!)}
        onPointerDown={event => {
          if (!event.isPrimary || event.button !== 0 || event.currentTarget.disabled) return
          event.preventDefault()
          event.currentTarget.setPointerCapture(event.pointerId)
          setPreview(position(event))
        }}
        onPointerMove={event => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) setPreview(position(event))
        }}
        onPointerUp={event => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
          const next = Math.round(position(event) * last)
          setPreview(null)
          if (!disabled && next !== index) onChange(levels[next]!.id)
        }}
        onLostPointerCapture={() => setPreview(null)}
        onChange={event => {
          if (preview === null) onChange(levels[event.target.valueAsNumber]!.id)
        }} />
    </div>
  </div>
}

type WorkState = { levels: string[]; value: string; model: string; disabled: boolean }

function WorkEffort({ state, onChange }: { state: WorkState; onChange: (value: string) => void }) {
  useNames()
  const id = useId()
  const panel = useRef<HTMLDivElement>(null)
  return <>
    <button type="button" className="control work-effort-trigger" disabled={state.disabled}
      popoverTarget={id} aria-label="选择 Work 推理强度" onClick={event => {
        if (panel.current) panel.current.style.bottom = `${Math.max(12, innerHeight - event.currentTarget.getBoundingClientRect().top + 8)}px`
      }}>{reasoningLabel(state.value)}⌄</button>
    <div ref={panel} id={id} popover="auto" className="reasoning-popover">
      <ReasoningSlider levels={[{ id: '', name: copy.default }, ...state.levels.map(id => ({ id, name: id }))]}
        value={state.value} defaultValue="" model={state.model} disabled={state.disabled} onChange={onChange} />
    </div>
  </>
}

/** Mount Work's slider with only levels advertised by the connected agent. */
export function mountWorkEffort(element: HTMLElement, onChange: (value: string) => void) {
  const root = createRoot(element)
  let previous = ''
  return { update(state: WorkState) {
    element.hidden = !state.levels.length
    const signature = JSON.stringify(state)
    if (signature === previous) return
    previous = signature
    if (!state.levels.length || state.disabled) element.querySelector<HTMLElement>('[popover]')?.hidePopover()
    root.render(<WorkEffort state={state} onChange={onChange} />)
  } }
}
