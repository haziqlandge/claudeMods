// Claude never starts or restarts an agent on its own. Every Agent call (a new subagent, or a resumed one)
// and every SendMessage to an agent (which resumes a finished one or hands it new work) waits here for the
// user's yes. A subagent handing its report back to its parent ("main") is not asked about.

const ALLOW = 'Allow'
const DENY = 'Deny'

function clip(text, n) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim()
  return s.length > n ? s.slice(0, n - 1) + '…' : s
}

// Dismissed, or no one to ask (a -p run): the answer is no.
async function approved($, question) {
  try {
    return (await $.ui.ask(question, { options: [ALLOW, DENY], header: 'Agent' })) === ALLOW
  } catch {
    return false
  }
}

const refused = (what) => ({
  deny: `agent-guard: the user did not approve ${what}. Ask them in chat first, and do not retry without their yes.`,
})

// If the guard itself fails before the call went ahead, refuse rather than let the agent run unasked.
const failClosed = ($, e, next) => (next.called ? next(e) : { deny: 'agent-guard: its check failed, so the agent was not started.' })

export const register = (on) => {
  on('tool.call', { tool: 'Agent' }, async ($, e, next) => {
    const who = e.subagent_type ? `a ${e.subagent_type} agent` : 'an agent'
    const model = e.model ? ` (${e.model}${e.effort ? `, ${e.effort}` : ''})` : ''
    const ok = await approved($, `Claude wants to start ${who}${model}: "${clip(e.description, 80)}". Allow it?`)
    return ok ? next(e) : refused('starting this agent')
  }).catch(failClosed)

  on('tool.call', { tool: 'SendMessage' }, async ($, e, next) => {
    if (String(e.to) === 'main') return next(e)
    const ok = await approved($, `Claude wants to message agent "${clip(e.to, 40)}", which resumes or re-tasks it: "${clip(e.summary || e.message, 90)}". Allow it?`)
    return ok ? next(e) : refused('messaging or resuming this agent')
  }).catch(failClosed)
}
