'use strict'

function createLoadingPage(iconBase64 = '') {
  const portrait = iconBase64
    ? `<img src="data:image/png;base64,${iconBase64}" alt="">`
    : '<span class="fallback">三叶</span>'
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="color-scheme" content="dark">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>三叶动漫</title>
  <style>
    :root{color-scheme:dark;font-family:"Microsoft YaHei UI","Microsoft YaHei",sans-serif;background:#071321;color:#f6f1e8}
    *{box-sizing:border-box}
    html,body{width:100%;height:100%;margin:0;overflow:hidden}
    body{display:grid;place-items:center;background:radial-gradient(circle at 50% 38%,#193754 0,#0b1a2d 38%,#071321 72%,#050d18 100%)}
    body::before,body::after{position:fixed;left:50%;top:50%;width:min(76vw,760px);aspect-ratio:1;border:1px solid rgba(143,165,181,.13);border-radius:50%;content:"";transform:translate(-50%,-50%);pointer-events:none}
    body::after{width:min(56vw,560px);border-color:rgba(168,84,99,.15)}
    main{position:relative;z-index:1;display:grid;width:min(520px,calc(100vw - 48px));place-items:center;text-align:center}
    .portrait{position:relative;display:grid;width:132px;height:132px;place-items:center;margin-bottom:24px}
    .portrait::before{position:absolute;inset:-7px;border:1px solid rgba(143,165,181,.38);border-top-color:#eaf2c4;border-right-color:transparent;border-radius:50%;content:"";animation:orbit 3.2s linear infinite}
    .portrait::after{position:absolute;inset:8px;border:1px solid rgba(168,84,99,.35);border-radius:50%;content:"";animation:breathe 3.2s ease-in-out infinite}
    .portrait img,.portrait .fallback{position:relative;z-index:1;display:grid;width:104px;height:104px;place-items:center;overflow:hidden;border:1px solid rgba(246,241,232,.7);border-radius:50%;background:#f6f1e8;color:#19283b;font-family:"Songti SC","Noto Serif SC",serif;font-size:32px;box-shadow:0 16px 48px rgba(0,0,0,.36)}
    .portrait img{object-fit:cover;object-position:50% 38%;transform:scale(1.22)}
    .kicker{margin:0 0 8px;color:#cbd9a6;font-size:10px;letter-spacing:.22em}
    h1{margin:0;font-family:"Songti SC","Noto Serif SC","Source Han Serif SC",serif;font-size:34px;font-weight:500;letter-spacing:.12em;line-height:1.2}
    .status{min-height:22px;margin:13px 0 0;color:#d7e0e6;font-size:14px;letter-spacing:.02em}
    .steps{display:flex;justify-content:center;gap:8px;margin:22px 0 0;padding:0;list-style:none}
    .steps span{display:block;width:30px;height:3px;border-radius:99px;background:rgba(143,165,181,.2);transition:background .25s ease,width .25s ease}
    .steps span.done{background:rgba(168,84,99,.75)}
    .steps span.active{width:46px;background:linear-gradient(90deg,#a85463,#eaf2c4)}
    .hint{margin:18px 0 0;color:#7f95a6;font-size:11px;letter-spacing:.03em}
    @keyframes orbit{to{transform:rotate(360deg)}}
    @keyframes breathe{0%,100%{opacity:.34;transform:scale(.88)}50%{opacity:.9;transform:scale(1)}}
    @media(max-width:560px){.portrait{width:112px;height:112px;margin-bottom:20px}.portrait img,.portrait .fallback{width:88px;height:88px}h1{font-size:29px}.status{font-size:13px}}
    @media(prefers-reduced-motion:reduce){.portrait::before,.portrait::after{animation:none}.steps span{transition:none}}
  </style>
</head>
<body>
  <main aria-label="三叶动漫正在启动">
    <div class="portrait">${portrait}</div>
    <p class="kicker">正在进入</p>
    <h1>三叶动漫</h1>
    <p class="status" id="startup-status" role="status" aria-live="polite">正在准备本地服务</p>
    <ol class="steps" aria-label="启动阶段">
      <li><span class="active"></span></li>
      <li><span></span></li>
      <li><span></span></li>
      <li><span></span></li>
    </ol>
    <p class="hint">首次启动会准备本地数据库与媒体服务</p>
  </main>
  <script>
    (() => {
      const status = document.getElementById('startup-status')
      const bars = [...document.querySelectorAll('.steps span')]
      window.setSanyeStartupStatus = value => {
        const text = String(value || '正在准备本地服务').replace(/\\s+/g, ' ').trim().slice(0, 120)
        status.textContent = text
        const step = /启动|服务/.test(text) ? 3 : /数据库就绪/.test(text) ? 2 : /数据库/.test(text) ? 1 : 0
        bars.forEach((bar, index) => {
          bar.classList.toggle('done', index < step)
          bar.classList.toggle('active', index === step)
        })
      }
    })()
  </script>
</body>
</html>`
}

function startupStatusScript(value) {
  const text = String(value || '正在准备本地服务').replace(/\s+/g, ' ').trim().slice(0, 120)
  return `window.setSanyeStartupStatus && window.setSanyeStartupStatus(${JSON.stringify(text)});`
}

module.exports = { createLoadingPage, startupStatusScript }
