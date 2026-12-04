// R10: shareable links. A train is shared as ?train=<uid>. Station links
// wait for the station board (R11), which does not exist yet.

const PARAM = 'train'

export function trainFromUrl() {
  try {
    return new URLSearchParams(window.location.search).get(PARAM) || null
  } catch {
    return null
  }
}

// Keeps the address bar in step with the selection, without adding history
export function writeTrainToUrl(uid) {
  try {
    const url = new URL(window.location.href)
    if (uid) url.searchParams.set(PARAM, uid)
    else url.searchParams.delete(PARAM)
    window.history.replaceState(null, '', url)
  } catch {
    return
  }
}

export function trainLink(uid) {
  try {
    const url = new URL(window.location.href)
    url.search = ''
    url.hash = ''
    url.searchParams.set(PARAM, uid)
    return url.toString()
  } catch {
    return ''
  }
}

// Copies the link; returns true if it worked
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}
