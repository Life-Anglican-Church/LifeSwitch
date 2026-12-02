'use strict'

const { app, BrowserWindow, ipcMain, powerMonitor, safeStorage, screen } = require('electron')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')
const { isIPv4 } = require('node:net')
const { randomUUID } = require('node:crypto')

if (!app.requestSingleInstanceLock()) app.quit()

let window, settingsFile, saved, saveTimer, pollTimer
let host = '', token = '', session = randomUUID()
let state = null, armed = false, simulator = false, busy = false
let polling = false, pending = false, awaiting = false, closing = false
let revision = 0, message = ''

function restore() {
  try { return JSON.parse(fs.readFileSync(settingsFile, 'utf8')) || {} }
  catch { return {} }
}

function save() {
  try {
    if (window && !window.isDestroyed() && !window.isMinimized()) {
      saved.bounds = window.getNormalBounds()
      saved.maximized = window.isMaximized()
    }
    fs.mkdirSync(path.dirname(settingsFile), { recursive: true })
    const temporary = settingsFile + '.tmp'
    fs.writeFileSync(temporary, JSON.stringify(saved))
    fs.renameSync(temporary, settingsFile)
    return true
  } catch { return false }
}

function scheduleSave() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(save, 250)
}

function restoredBounds() {
  const bounds = saved.bounds
  if (!bounds || !['x', 'y', 'width', 'height'].every(key => Number.isInteger(bounds[key])) ||
      bounds.width < 300 || bounds.height < 220) return { width: 1000, height: 760 }
  const area = screen.getDisplayMatching(bounds).workArea
  const width = Math.min(bounds.width, area.width)
  const height = Math.min(bounds.height, area.height)
  return {
    width, height,
    x: Math.min(Math.max(bounds.x, area.x), area.x + area.width - width),
    y: Math.min(Math.max(bounds.y, area.y), area.y + area.height - height),
  }
}

function view() {
  return {
    host, paired: Boolean(host && token), state, armed, simulator, message,
    waiting: busy || pending || awaiting,
  }
}

function publish() {
  if (window && !window.isDestroyed()) window.webContents.send('remote:view', view())
}

function request(address, code, id, action, body) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? undefined : JSON.stringify(body)
    const headers = { Authorization: 'Bearer ' + code, 'X-LifeSWITCH-Session': id }
    if (data !== undefined) {
      headers['Content-Type'] = 'application/json'
      headers['Content-Length'] = Buffer.byteLength(data)
    }
    const req = http.request({
      host: address, port: 8765, path: '/' + action,
      method: data === undefined ? 'GET' : 'POST', headers, agent: false,
    }, res => {
      let raw = ''
      res.setEncoding('utf8')
      res.on('data', chunk => {
        raw += chunk
        if (raw.length > 65536) req.destroy(new Error('Unexpected booth response'))
      })
      res.on('error', reject)
      res.on('end', () => {
        try {
          const reply = JSON.parse(raw)
          if (res.statusCode !== 200) {
            const failure = new Error(reply.error || 'Booth request rejected')
            failure.status = res.statusCode
            reject(failure)
          } else {
            resolve(reply)
          }
        } catch (error) { reject(error) }
      })
    })
    const timeout = setTimeout(() => req.destroy(new Error('Booth did not respond')), action === 'state' ? 2200 : 10500)
    req.on('error', reject)
    req.on('close', () => clearTimeout(timeout))
    req.end(data)
  })
}

function disarm() {
  const previous = session
  const release = armed || pending
  session = randomUUID()
  revision++
  armed = false
  pending = false
  awaiting = false
  if (release && host && token) return request(host, token, previous, 'disarm', {}).catch(() => {})
  return Promise.resolve()
}

async function refresh() {
  if (!host || !token || polling || closing || window?.isMinimized()) return
  polling = true
  const id = session
  const epoch = revision
  try {
    const next = await request(host, token, id, 'state')
    if (id !== session || epoch !== revision || closing) return
    state = next.state
    simulator = next.simulator
    busy = next.busy
    awaiting = false
    if ((armed && !pending && !next.armed) || (!state && (armed || pending))) {
      message = pending ? 'Outcome unknown. Check the physical switcher.' : 'Live control ended. Re-enable when ready.'
      void disarm()
    } else if (message === 'Booth service unreachable' || message === 'Pairing code rejected') {
      message = ''
    }
  } catch (error) {
    if (id !== session || epoch !== revision || closing) return
    message = pending && armed ? 'Outcome unknown. Check the physical switcher.'
      : error.status === 401 ? 'Pairing code rejected' : 'Booth service unreachable'
    state = null
    busy = false
    void disarm()
  } finally {
    polling = false
    publish()
  }
}

async function command(action, source) {
  if (closing || window.isMinimized() || !state || busy || pending || awaiting || (!armed && action !== 'arm')) return
  let body
  if (action === 'arm' && !armed) body = {}
  if (action === 'preview' && state.inputs.some(input => input.id === source)) body = { source }
  if (action === 'dsk') body = { onAir: !state.dsk }
  if ((action === 'cut' || action === 'auto') && !state.transitioning) {
    body = { preview: state.preview, program: state.program }
  }
  if (!body) return

  const id = session
  pending = true
  revision++
  message = action === 'arm' ? 'Enabling Live control…' : 'Waiting for ATEM confirmation…'
  publish()
  try {
    await request(host, token, id, action, body)
    if (id !== session || closing) return
    revision++
    if (action === 'arm') armed = true
    pending = false
    awaiting = true
    message = action === 'arm' ? '' : 'ATEM state confirmed'
  } catch (error) {
    if (id !== session || closing) return
    message = error.status && error.status < 500 ? error.message
      : action === 'arm' ? 'Could not enable Live control.' : 'Outcome unknown. Check the physical switcher.'
    void disarm()
  }
  publish()
  void refresh()
}

function initIpc() {
  function handle(channel, listener) {
    ipcMain.handle(channel, (event, ...args) => {
      if (event.sender !== window?.webContents || event.senderFrame !== window.webContents.mainFrame) {
        throw new Error('Invalid remote window')
      }
      return listener(...args)
    })
  }
  handle('remote:view', view)
  handle('remote:pair', (address, rawCode) => {
    if (typeof address !== 'string' || typeof rawCode !== 'string') throw new Error('Invalid pairing details')
    address = address.trim()
    const code = rawCode.trim().toLowerCase()
    if (!isIPv4(address) || !/^[a-f0-9]{32}$/.test(code)) throw new Error('Enter a booth IPv4 address and a 32-character pairing code.')
    void disarm()
    host = address
    token = code
    state = null
    simulator = false
    busy = false
    message = ''
    saved.host = host
    saved.code = null
    const encrypted = safeStorage.isEncryptionAvailable()
    if (encrypted) saved.code = safeStorage.encryptString(token).toString('base64')
    const remembered = save() && encrypted
    publish()
    void refresh()
    return remembered
  })
  handle('remote:command', command)
  handle('remote:disarm', () => { void disarm(); message = ''; publish() })
}

app.whenReady().then(() => {
  if (!app.hasSingleInstanceLock()) return
  settingsFile = path.join(app.getPath('userData'), 'remote-settings.json')
  saved = restore()
  if (typeof saved.host === 'string' && isIPv4(saved.host)) host = saved.host
  try {
    if (saved.code && safeStorage.isEncryptionAvailable()) {
      const restored = safeStorage.decryptString(Buffer.from(saved.code, 'base64'))
      if (/^[a-f0-9]{32}$/.test(restored)) token = restored
    }
  } catch { /* Pair again if the Windows user profile changed. */ }

  window = new BrowserWindow({
    ...restoredBounds(), minWidth: 300, minHeight: 220,
    show: false, autoHideMenuBar: true, backgroundColor: '#110e12',
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true },
  })
  initIpc()
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', event => event.preventDefault())
  window.setMenu(null)
  window.once('ready-to-show', () => {
    if (saved.maximized) window.maximize()
    window.show()
  })
  for (const event of ['move', 'resize', 'maximize', 'unmaximize']) window.on(event, scheduleSave)
  window.on('minimize', () => { void disarm(); state = null; publish() })
  window.on('restore', () => { void refresh() })
  const deactivate = () => { void disarm(); state = null; publish() }
  powerMonitor.on('suspend', deactivate)
  powerMonitor.on('lock-screen', deactivate)
  window.on('close', () => {
    closing = true
    clearInterval(pollTimer)
    clearTimeout(saveTimer)
    save()
    void disarm()
  })
  window.loadFile('index.html')
  pollTimer = setInterval(refresh, 850)
  void refresh()
})

app.on('second-instance', () => {
  if (!window) return
  if (window.isMinimized()) window.restore()
  window.focus()
})
app.on('window-all-closed', () => app.quit())
