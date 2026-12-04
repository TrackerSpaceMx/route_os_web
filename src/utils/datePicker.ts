const PICKER_TYPES = new Set(['date', 'datetime-local', 'time', 'month', 'week'])

export function enableDatePickerOnClick() {
  document.addEventListener('click', e => {
    const el = e.target
    if (!(el instanceof HTMLInputElement) || !PICKER_TYPES.has(el.type) || el.disabled || el.readOnly) return
    try {
      el.showPicker()
    } catch {
      return
    }
  })
}
