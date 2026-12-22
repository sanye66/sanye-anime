const { readdir, readFile } = require('node:fs/promises')
const { createHash } = require('node:crypto')
const path = require('node:path')

const repository = path.resolve(__dirname, '..')
const services = ['anime', 'search', 'favorite']

async function treeHashes(root, directory = '') {
  const hashes = {}
  for (const entry of await readdir(path.join(root, directory), { withFileTypes: true })) {
    const relative = path.posix.join(directory, entry.name)
    if (entry.isDirectory()) Object.assign(hashes, await treeHashes(root, relative))
    else if (entry.isFile()) hashes[relative] = await hashFile(path.join(root, relative))
  }
  return hashes
}

async function hashFile(file) {
  return createHash('sha256').update(await readFile(file)).digest('hex')
}

async function verifyPreparedBuild(runtime, repo = repository) {
  const source = await treeHashes(path.join(repo, 'sanye_client/dist-desktop'))
  if (!source['index.html']) throw new Error('缺少桌面前端构建入口。')
  const packaged = await treeHashes(path.join(runtime, 'client'))
  const differences = Object.keys(source).filter(file => packaged[file] !== source[file]).map(file => `client/${file}`)
  for (const file of Object.keys(packaged)) {
    if (!Object.hasOwn(source, file) && !file.startsWith('admin-profile/profile/')) differences.push(`client/${file}`)
  }
  for (const service of services) {
    const name = `sanye-server-${service}`
    const original = path.join(repo, 'sanye_server', name, 'target', `${name}-0.1.0-SNAPSHOT.jar`)
    const relative = `jars/${service}.jar`
    if (await hashFile(original) !== await hashFile(path.join(runtime, relative))) differences.push(relative)
  }
  if (differences.length) throw new Error(`桌面运行包与本次构建不一致，请重新准备运行时：${differences.slice(0, 8).join('、')}`)
  return { clientFiles: Object.keys(source).length, services: services.length, clientEntrySha256: source['index.html'] }
}

module.exports = { verifyPreparedBuild }
if (require.main === module) {
  const runtime = process.argv[2] || path.join(__dirname, 'runtime')
  verifyPreparedBuild(runtime).then(result => console.log(JSON.stringify(result))).catch(error => {
    console.error(error.message)
    process.exitCode = 1
  })
}
