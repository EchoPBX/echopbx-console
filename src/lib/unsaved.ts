// Set by the one page that holds unsaved edits, so that leaving it can ask first.
let unsaved = false

export const setUnsaved = (value: boolean) => { unsaved = value }
export const hasUnsaved = () => unsaved
