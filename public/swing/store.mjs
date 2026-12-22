// Saved numbers: on the site they go to the signed-in account; in the trial
// page they stay in this browser.
const KEY = 'swing-trial-log'
const local = {
  read() { try { return JSON.parse(localStorage.getItem(KEY)) || { sessions: [] } } catch { return { sessions: [] } } },
  write(log) { try { localStorage.setItem(KEY, JSON.stringify(log)) } catch { /* private mode: kept for this visit only */ } return log },
}
function trial() {
  let log = local.read()
  return {
    get: async () => log,
    save: async (session) => (log = local.write({ sessions: [session, ...log.sessions.filter((s) => s.id !== session.id)].sort((a, b) => b.date.localeCompare(a.date)) })),
    remove: async (id) => (log = local.write({ sessions: log.sessions.filter((s) => s.id !== id) })),
  }
}
function account(request) {
  const call = async (body) => {
    const r = await request('/api/swing/log', body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined)
    const data = await r.json().catch(() => ({}))
    if (!r.ok) throw Error(data.error || '没有存上，请再试一次。')
    return data
  }
  return { get: () => call(), save: (session) => call({ action: 'save', session }), remove: (id) => call({ action: 'remove', id }) }
}
export const createStore = (request) => (request ? account(request) : trial())
