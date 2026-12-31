// 两份文本只在本页编辑，不提交、不持久化。
function localEditor(id, filename) {
  const field = document.getElementById(`${id}-text`)
  const status = document.getElementById(`${id}-status`)
  field.addEventListener('input', () => { status.textContent = '' })
  document.getElementById(`${id}-copy`).addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(field.value)
      status.textContent = '已复制到剪贴板。请自行发给信任的管理员。'
    } catch {
      field.focus()
      field.select()
      status.textContent = '浏览器不允许自动复制，请手动复制已选中的文字。'
    }
  })
  document.getElementById(`${id}-download`).addEventListener('click', () => {
    const file = new Blob([field.value, '\n'], { type: 'text/plain;charset=utf-8' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(file)
    link.download = `labweaver-${filename()}.txt`
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 0)
    status.textContent = '已请求下载文本文件，内容没有上传。'
  })
  return { field, status }
}

const pilot = localEditor('pilot', () => 'pilot')
const sizing = document.getElementById('sizing')
const totals = document.getElementById('totals')
function estimate() {
  if (!sizing.matches(':valid')) {
    totals.value = '请为每项填写范围内的正整数。'
    return
  }
  const { seats, cpu, ram, disk } = Object.fromEntries(new FormData(sizing))
  totals.value = `${seats * cpu} vCPU · ${seats * ram} GiB 内存 · ${seats * disk} GiB 磁盘`
  return `同时 ${seats} 人，每人 ${cpu} vCPU / ${ram} GiB 内存 / ${disk} GiB 磁盘；合计 ${totals.value}。`
}
sizing.addEventListener('input', estimate)
sizing.addEventListener('submit', event => {
  event.preventDefault()
  const result = estimate()
  if (!result) return
  const line = `资源估算：${result}`
  const text = pilot.field.value
  if (!text.split('\\n').includes(line)) {
    const next = text + (text.endsWith('\\n') ? '' : '\\n') + line
    if (next.length > pilot.field.maxLength) {
      totals.value = '需求单已满，请先精简内容。'
      return
    }
    pilot.field.value = next
  }
  location.hash = 'pilot'
  pilot.field.focus()
  pilot.field.scrollTop = pilot.field.scrollHeight
  pilot.status.textContent = '估算已加入需求单，原有内容已保留。'
})
sizing.hidden = false
estimate()
const sceneField = document.getElementById('feedback-scene')
const feedback = localEditor('feedback', () => `feedback-${sceneField.value}`)
let edited = feedback.field.value !== feedback.field.defaultValue

function chooseFeedback(scene) {
  if (edited) return
  sceneField.value = scene
  const label = sceneField.selectedOptions[0].label
  feedback.field.value = feedback.field.defaultValue.replace(/^场景：.*/, `场景：${label}`)
  feedback.status.textContent = ''
}

feedback.field.addEventListener('input', () => { edited = true })
sceneField.addEventListener('change', () => chooseFeedback(sceneField.value))

const videos = document.querySelectorAll('video')
let pendingSeek = null

function pauseVideos(except) {
  if (pendingSeek && pendingSeek.video !== except) pendingSeek = null
  for (const video of videos) {
    if (video !== except && !video.paused) video.pause()
  }
}

function mediaMessage(video, message) {
  video.closest('figure').querySelector('.media-status').textContent = message
}

function playbackFailed(video) {
  if (pendingSeek?.video === video) pendingSeek = null
  mediaMessage(video, '播放失败。请使用播放器重试、下载 MP4 或阅读下方文字。')
}

function seekWhenReady(video) {
  if (pendingSeek?.video !== video || video.readyState < HTMLMediaElement.HAVE_METADATA) return
  video.currentTime = pendingSeek.seconds
  pendingSeek = null
}

function playAt(video, seconds) {
  pauseVideos(video)
  video.scrollIntoView({ block: 'center' })
  video.focus({ preventScroll: true })
  if (video.error) video.load()
  pendingSeek = { video, seconds }
  seekWhenReady(video)
  // 在手势回调内启动加载。metadata 事件只负责定位，绝不恢复用户已暂停的播放。
  video.play().catch(error => {
    if (error.name !== 'AbortError') playbackFailed(video)
  })
}

for (const video of videos) {
  const track = video.querySelector('track')
  video.addEventListener('play', () => {
    if (!video.paused) pauseVideos(video)
  })
  video.addEventListener('pause', () => {
    if (video.paused && pendingSeek?.video === video) pendingSeek = null
  })
  video.addEventListener('loadedmetadata', () => seekWhenReady(video))
  video.addEventListener('error', () => playbackFailed(video))
  const showCaptionStatus = () => {
    if (video.error) return
    const failed = track.readyState === HTMLTrackElement.ERROR
    mediaMessage(video, failed ? '字幕未能加载。请阅读下方文字或下载 VTT。' : '')
  }
  video.addEventListener('playing', showCaptionStatus)
  track.addEventListener('error', showCaptionStatus)
  track.addEventListener('load', showCaptionStatus)
  if (video.error) playbackFailed(video)
  else showCaptionStatus()
}

function plainClick(event) {
  return event.button === 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey
}

document.querySelector('.hero a[href="#film"]').addEventListener('click', event => {
  if (!plainClick(event)) return
  event.preventDefault()
  if (location.hash !== '#film') history.pushState(null, '', '#film')
  playAt(document.getElementById('story-video'), 0)
})
for (const button of document.querySelectorAll('.chapters button')) {
  button.addEventListener('click', () => {
    playAt(document.getElementById(button.dataset.video), Number(button.dataset.seek))
  })
}

// 无脚本时是普通目录和六篇完整文章。只有接管后才启用单选和方向键。
const tablist = document.querySelector('.tablist')
const tabs = [...tablist.querySelectorAll('a')]
const stacked = matchMedia('(max-width: 60rem)')
const panelFor = tab => document.getElementById(tab.hash.slice(1))
let activeTab

function sceneFromHash(hash = location.hash) {
  return tabs.find(tab => tab.hash === hash) ?? tabs[0]
}

function selectScene(active) {
  if (active === activeTab) return
  pauseVideos()
  for (const tab of tabs) {
    const selected = tab === active
    tab.tabIndex = selected ? 0 : -1
    tab.setAttribute('aria-selected', String(selected))
    panelFor(tab).hidden = !selected
  }
  activeTab = active
  chooseFeedback(active.hash.slice('#scene-'.length))
}

function showScene(tab) {
  selectScene(tab)
  const panel = panelFor(tab)
  panel.scrollIntoView({ block: 'start' })
  const target = stacked.matches ? panel.querySelector('h3') : tab
  target.focus({ preventScroll: true })
}

function followHash() {
  if (location.hash.startsWith('#scene-')) {
    const tab = sceneFromHash()
    if (tab.hash !== location.hash) history.replaceState(null, '', tab.hash)
    showScene(tab)
  } else {
    if (history.state?.scene) selectScene(sceneFromHash(history.state.scene))
    else if (!location.hash) selectScene(tabs[0])
    if (location.hash === '#feedback') document.getElementById('feedback').open = true
  }
}

for (const tab of tabs) {
  const panel = panelFor(tab)
  tab.querySelector('.runtime').textContent = panel.querySelector('.film-duration').textContent
  tab.setAttribute('role', 'tab')
  tab.setAttribute('aria-controls', panel.id)
  panel.setAttribute('role', 'tabpanel')
  panel.tabIndex = -1
  panel.setAttribute('aria-labelledby', tab.id)
}
tablist.setAttribute('role', 'tablist')
tablist.setAttribute('aria-orientation', 'vertical')
tablist.addEventListener('keydown', event => {
  const index = tabs.indexOf(event.target)
  if (index < 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  const positions = {
    ArrowUp: (index + tabs.length - 1) % tabs.length,
    ArrowLeft: (index + tabs.length - 1) % tabs.length,
    ArrowDown: (index + 1) % tabs.length,
    ArrowRight: (index + 1) % tabs.length,
    Home: 0,
    End: tabs.length - 1,
  }
  if (event.key === ' ') {
    event.preventDefault()
    event.target.click()
    return
  }
  const next = tabs[positions[event.key]]
  if (!next) return
  event.preventDefault()
  selectScene(next)
  history.replaceState(null, '', next.hash)
  next.focus()
})

for (const link of document.querySelectorAll('a[href^="#scene-"]')) {
  link.addEventListener('click', event => {
    if (!plainClick(event)) return
    event.preventDefault()
    if (location.hash !== link.hash) {
      // 返回课表或其他普通锚点时，也还原当时选中的课程。
      if (!location.hash.startsWith('#scene-')) history.replaceState({ scene: activeTab.hash }, '')
      history.pushState(null, '', link.hash)
    }
    showScene(sceneFromHash())
  })
}
window.addEventListener('hashchange', followHash)
selectScene(sceneFromHash())
document.documentElement.classList.add('js')
followHash()
