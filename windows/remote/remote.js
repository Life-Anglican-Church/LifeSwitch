'use strict'

const remote = window.lifeswitch
const get = id => document.getElementById(id)
const text = (node, value) => { if (node.textContent !== value) node.textContent = value }

const controls = {
  status: get('connection-status'), preview: get('preview-name'), program: get('program-name'),
  dsk: get('dsk'), dskStatus: get('dsk-status'), live: get('live'), message: get('message'),
}
const buttons = Array.from(document.querySelectorAll('[data-action]'))
const sourceNames = new Map()
let activeHost = ''
const sources = Array.from({ length: 8 }, (_, index) => {
  const id = index + 1
  const button = document.createElement('button')
  button.className = 'source'
  button.disabled = true
  const number = document.createElement('span')
  number.className = 'source-number'
  number.textContent = id
  const name = document.createElement('span')
  const tally = document.createElement('span')
  tally.className = 'source-tally'
  button.append(number, name, tally)
  button.addEventListener('click', () => remote.command('preview', id))
  get('sources').append(button)
  return { id, button, name, tally }
})

let current
function render(view) {
  current = view
  if (view.host !== activeHost) {
    sourceNames.clear()
    activeHost = view.host
  }
  const { state, simulator, armed, waiting } = view
  const inputs = new Map((state?.inputs || []).map(input => [input.id, input.name]))
  inputs.forEach((name, id) => { if (name) sourceNames.set(id, name) })
  const nameOf = id => sourceNames.get(id) || 'Input ' + id
  text(controls.status, !view.paired ? 'Pair with the booth' : !state ? 'Switcher unavailable'
    : simulator ? 'Simulator · No physical ATEM' : 'ATEM connected')
  controls.status.classList.toggle('ready', Boolean(state && !simulator))
  controls.status.classList.toggle('simulated', Boolean(state && simulator))
  text(controls.preview, state ? nameOf(state.preview) : '—')
  text(controls.program, state ? nameOf(state.program) : '—')
  text(controls.live, armed ? 'Live control · On' : 'Monitor only')
  controls.live.setAttribute('aria-pressed', armed)
  controls.live.disabled = !armed && (!state || waiting)
  const enabled = Boolean(state && armed && !waiting)
  controls.dsk.disabled = !enabled
  controls.dsk.setAttribute('aria-pressed', Boolean(state?.dsk))
  text(controls.dskStatus, !state ? 'Unavailable' : state.dsk ? 'On air' : 'Off air')
  buttons.forEach(button => { button.disabled = !enabled || state?.transitioning })
  for (const source of sources) {
    const { id, button, name, tally } = source
    const label = nameOf(id)
    const mark = [state?.preview === id && 'Preview', state?.program === id && 'Program'].filter(Boolean).join(' / ')
    text(name, label)
    text(tally, mark)
    button.dataset.tally = mark
    button.setAttribute('aria-label', [label === 'Input ' + id ? label : 'Input ' + id + ', ' + label, mark].filter(Boolean).join(', '))
    button.disabled = !enabled || !inputs.has(id)
  }
  text(controls.message, view.message)
  controls.message.hidden = !view.message
}

buttons.forEach(button => button.addEventListener('click', () => remote.command(button.dataset.action)))
controls.dsk.addEventListener('click', () => remote.command('dsk'))
controls.live.addEventListener('click', () => {
  if (current?.armed) remote.disarm()
  else get('arm-dialog').showModal()
})
get('arm-dialog').addEventListener('close', event => {
  if (event.target.returnValue === 'enable' && !current?.armed) remote.command('arm')
  event.target.returnValue = ''
})
get('connection').addEventListener('click', () => {
  get('host').value = current?.host || ''
  get('code').value = ''
  get('pair-error').hidden = true
  get('pair-dialog').showModal()
})
get('cancel-pair').addEventListener('click', () => get('pair-dialog').close())
get('pair-form').addEventListener('submit', async event => {
  event.preventDefault()
  const button = event.currentTarget.querySelector('[type=submit]')
  button.disabled = true
  try {
    const remembered = await remote.pair(get('host').value, get('code').value)
    get('code').value = ''
    if (!remembered) {
      text(get('pair-error'), 'Connected for this session. Windows could not save the pairing securely.')
      get('pair-error').hidden = false
      return
    }
    get('pair-dialog').close()
  } catch (error) {
    text(get('pair-error'), error.message.replace(/^Error invoking remote method '[^']+': Error: /, ''))
    get('pair-error').hidden = false
  } finally {
    button.disabled = false
  }
})

remote.subscribe(render)
remote.snapshot().then(render)
