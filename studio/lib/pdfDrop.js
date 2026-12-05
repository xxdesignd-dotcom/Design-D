let opener = null

export function registerPdfOpener(openPdf) {
  opener = openPdf
  return () => {
    if (opener === openPdf) opener = null
  }
}

export function openDroppedPdf(file) {
  if (typeof opener === 'function') opener(file)
}

export function isPdfFile(file) {
  if (!file) return false
  const type = String(file.type || '').toLowerCase()
  if (type === 'application/pdf' || type === 'application/x-pdf') return true
  return /\.pdf$/i.test(file.name || '')
}

export function dragHasFiles(event) {
  const types = event.dataTransfer && event.dataTransfer.types
  return Boolean(types && [...types].includes('Files'))
}
