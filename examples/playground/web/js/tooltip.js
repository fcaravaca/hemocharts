// Blood supplies the label and decides where it fits. The DOM measures
// the rendered text, including line wrapping and the current font.
export function createTooltip(wasm) {
  const el = document.createElement('div')
  el.className = 'hc-tip'
  document.body.appendChild(el)

  function hideTip() {
    el.style.display = 'none'
  }

  function moveTip(text, x, y, color = '') {
    if (!text) return hideTip()
    if (el.textContent !== text) el.textContent = text
    el.style.borderColor = color
    el.style.display = 'block'
    const { clientWidth, clientHeight } = document.documentElement
    const { offsetWidth, offsetHeight } = el
    el.style.left = wasm.hc_tip_axis(x, offsetWidth, clientWidth, 0) + 'px'
    el.style.top = wasm.hc_tip_axis(y, offsetHeight, clientHeight, 1) + 'px'
  }

  window.addEventListener('resize', hideTip)
  window.addEventListener('scroll', hideTip, true)
  return { moveTip, hideTip }
}
