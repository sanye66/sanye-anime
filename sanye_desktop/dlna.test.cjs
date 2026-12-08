const test = require('node:test')
const assert = require('node:assert/strict')
const { createServer } = require('node:http')
const {
  MAX_DESCRIPTION_BYTES,
  createDlnaService,
  didl,
  envelope,
  fetchText,
  isLocalHostname,
  renderer,
  soap,
  ssdpLocation,
} = require('./dlna.cjs')

function rendererXml(controlUrl, details = {}) {
  return '<root><device><deviceType>urn:schemas-upnp-org:device:MediaRenderer:1</deviceType>'
    + `<friendlyName>${details.name ?? '客厅电视'}</friendlyName>`
    + `<modelName>${details.model ?? 'TV'}</modelName><UDN>${details.udn ?? 'uuid:one'}</UDN><serviceList><service>`
    + '<serviceType>urn:schemas-upnp-org:service:AVTransport:1</serviceType>'
    + `<controlURL>${controlUrl}</controlURL></service></serviceList></device></root>`
}

async function listen(handler) {
  const server = createServer(handler)
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  return {
    server,
    origin: `http://127.0.0.1:${server.address().port}`,
    close: async () => {
      server.closeAllConnections?.()
      await new Promise(resolve => server.close(resolve))
    },
  }
}

test('解析 SSDP 位置并提取同一私网主机上的 MediaRenderer 控制地址', () => {
  assert.equal(ssdpLocation('HTTP/1.1 200 OK\r\nLOCATION: http://192.168.1.8:49152/device.xml\r\n\r\n'),
    'http://192.168.1.8:49152/device.xml')
  const found = renderer('http://192.168.1.8:49152/device.xml',
    rendererXml('/upnp/control/avtransport'))
  assert.equal(found.name, '客厅电视')
  assert.equal(found.controlUrl, 'http://192.168.1.8:49152/upnp/control/avtransport')
  assert.equal(isLocalHostname('10.1.2.3'), true)
  assert.equal(isLocalHostname('172.31.5.6'), true)
  assert.equal(isLocalHostname('127.0.0.1'), true)
  assert.equal(isLocalHostname('::1'), true)
  assert.equal(isLocalHostname('8.8.8.8'), false)
})

test('可注入发现完成完整投送与停止，且伪造的接收方记录真实 SOAP 指令', async () => {
  const calls = []
  const receiver = await listen((request, response) => {
    if (request.method === 'GET' && request.url === '/device.xml') {
      response.setHeader('Content-Type', 'text/xml')
      response.end(rendererXml('/upnp/control/avtransport'))
      return
    }
    if (request.method === 'POST' && request.url === '/upnp/control/avtransport') {
      const chunks = []
      request.on('data', chunk => chunks.push(chunk))
      request.on('end', () => {
        calls.push({
          action: request.headers.soapaction,
          body: Buffer.concat(chunks).toString('utf8'),
        })
        response.writeHead(200, { 'Content-Type': 'text/xml' })
        response.end('<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body/></s:Envelope>')
      })
      return
    }
    response.writeHead(404).end()
  })
  try {
    const location = `${receiver.origin}/device.xml`
    const service = createDlnaService({
      listLocations: async () => [location, location],
      readDescription: fetchText,
    })
    const found = await service.discover()
    assert.equal(found.length, 1)
    assert.equal(found[0].name, '客厅电视')
    const name = await service.cast({
      id: found[0].id,
      url: 'https://media.example/video.m3u8?token=abc',
      mimeType: 'application/x-mpegURL',
      title: '测试 <视频> & 第一集',
    })
    assert.equal(name, '客厅电视')
    await service.stop(found[0].id)
    assert.equal(calls.length, 3)
    assert.match(calls[0].action, /#SetAVTransportURI/)
    assert.ok(calls[0].body.includes('https://media.example/video.m3u8?token=abc'))
    assert.ok(calls[0].body.includes('测试 &amp;lt;视频&amp;gt; &amp;amp; 第一集'))
    assert.match(calls[1].action, /#Play/)
    assert.match(calls[2].action, /#Stop/)
  } finally {
    await receiver.close()
  }
})

test('设备描述读取和控制请求都有硬超时', async () => {
  const stuck = await listen(() => {})
  try {
    await assert.rejects(
      fetchText(`${stuck.origin}/device.xml`, { timeoutMs: 40 }),
      /设备描述读取超时/,
    )
    const location = `${stuck.origin}/device.xml`
    const service = createDlnaService({
      listLocations: async () => [location],
      readDescription: async () => rendererXml('/control'),
      requestSoap: (endpoint, action, args) => soap(endpoint, action, args, { timeoutMs: 40 }),
    })
    const [device] = await service.discover()
    await assert.rejects(service.cast({
      id: device.id,
      url: 'https://media.example/video.mp4',
      mimeType: 'video/mp4',
      title: '超时测试',
    }), /接收方控制请求超时/)
  } finally {
    await stuck.close()
  }
})

test('拒绝非局域网、跨主机、凭据、非法协议和超大设备描述', async () => {
  assert.throws(
    () => ssdpLocation('HTTP/1.1 200 OK\r\nLOCATION: http://8.8.8.8/device.xml\r\n\r\n'),
    /设备地址无效/,
  )
  assert.throws(
    () => renderer('http://192.168.1.8/device.xml', rendererXml('http://192.168.1.9/control')),
    /同一主机/,
  )
  assert.throws(
    () => renderer('http://192.168.1.8/device.xml', rendererXml('http://user:secret@192.168.1.8/control')),
    /控制地址无效/,
  )
  assert.throws(
    () => renderer('http://192.168.1.8/device.xml', rendererXml('file:///control')),
    /控制地址无效/,
  )
  assert.throws(
    () => renderer('http://192.168.1.8/device.xml',
      '<root><device><deviceType>urn:schemas-upnp-org:device:Basic:1</deviceType>'
      + '<friendlyName>Router</friendlyName></device></root>'),
    /媒体渲染器/,
  )
  assert.throws(
    () => renderer('http://192.168.1.8/device.xml', rendererXml('/control'), { maxBytes: 32 }),
    /设备描述过大/,
  )

  const service = createDlnaService({
    listLocations: async () => [
      'http://192.168.1.8/device.xml',
      'http://192.168.1.9/device.xml',
      'http://192.168.1.10/device.xml',
    ],
    readDescription: async location => location.includes('192.168.1.8')
      ? `${rendererXml('/control')}${' '.repeat(MAX_DESCRIPTION_BYTES)}`
      : location.includes('192.168.1.9')
        ? rendererXml('http://192.168.1.10/control')
        : '<root><device><friendlyName>普通设备</friendlyName></device></root>',
  })
  assert.deepEqual(await service.discover(), [])
})

test('DIDL 与 SOAP 对不可信文本进行转义，并拒绝不存在的设备', async () => {
  const metadata = didl('A & B <script>', 'https://cdn.example/video.m3u8?a=1&b=2', 'application/x-mpegURL')
  assert.match(metadata, /A &amp; B &lt;script&gt;/)
  assert.doesNotMatch(metadata, /<script>/)
  assert.match(envelope('Play', '<InstanceID>0</InstanceID>'), /AVTransport:1/)
  const service = createDlnaService()
  await assert.rejects(service.stop('missing'), /设备已失效/)
  await assert.rejects(service.cast({
    id: 'missing',
    url: 'https://media.example/video.mp4',
    mimeType: 'video/mp4',
    title: '不存在',
  }), /设备已失效/)
})
