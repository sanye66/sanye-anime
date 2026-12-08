import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import vm from 'node:vm'

const require = createRequire(new URL('../sanye_admin/package.json', import.meta.url))
const ts = require('typescript')
const source = readFileSync(new URL('../sanye_admin/src/views/roleView.vue', import.meta.url), 'utf8')
  .match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1]
const compiled = ts.transpileModule(source + '\nexport { openEdit, openCreate, loadMenus, save, menuTreeRef, menuReady, menuLoading, roleForm, dialogVisible };',
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const role = id => ({ roleId: id, roleName: `角色${id}`, roleKey: `role${id}`, status: '0' })
const deferred = () => {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

function setup(overrides = {}) {
  let checked = []
  const writes = []
  const api = {
    detail: async id => ({ data: role(id) }),
    menuTree: async () => ({ menus: [], checkedKeys: [] }),
    edit: async body => { writes.push(structuredClone(body)); return { code: 200 } },
    add: async body => { writes.push(structuredClone(body)); return { code: 200 } },
    list: async () => ({ rows: [], total: 0 }),
    ...overrides,
  }
  const vue = {
    reactive: value => value,
    ref: value => ({ value }),
    nextTick: async () => {},
    onMounted: () => {},
    watch: (ref, callback) => {
      let value = ref.value
      Object.defineProperty(ref, 'value', { get: () => value, set: next => { const old = value; value = next; if (old !== next) callback(next) } })
    },
  }
  const exports = {}
  vm.runInNewContext(compiled, { exports, require: name => {
    if (name === 'vue') return vue
    if (name === '@/api/system') return { adminRoleApi: api }
    if (name === '@/stores/auth') return { useAuthStore: () => ({}) }
    if (name === 'element-plus') return { ElMessage: { warning() {}, success() {}, error() {} } }
    throw new Error(name)
  } })
  exports.menuTreeRef.value = { setCheckedKeys: value => { checked = value }, getCheckedKeys: () => checked, getHalfCheckedKeys: () => [] }
  return { ...exports, writes, api }
}

test('权限树失败不写入空授权，重试成功后保留已勾选菜单', async () => {
  const state = setup({ menuTree: async () => { throw new Error('网络失败') } })
  await state.openEdit(role(2))
  await state.save()
  assert.equal(state.writes.length, 0)
  assert.equal(state.menuReady.value, false)
  state.api.menuTree = async () => ({ menus: [{ menuId: 100 }], checkedKeys: [100] })
  await state.loadMenus(2)
  await state.save()
  assert.equal(state.writes.length, 1)
  assert.deepEqual(state.writes[0].menuIds, [100])
})

test('详情和权限树未完成时不能保存，成功加载的空授权仍可明确保存', async () => {
  const detail = deferred(), menus = deferred()
  const state = setup({ detail: () => detail.promise, menuTree: () => menus.promise })
  const pending = state.openEdit(role(2))
  await state.save()
  assert.equal(state.writes.length, 0)
  detail.resolve({ data: role(2) })
  await Promise.resolve()
  await state.save()
  assert.equal(state.writes.length, 0)
  menus.resolve({ menus: [], checkedKeys: [] })
  await pending
  await state.save()
  assert.equal(state.writes.length, 1)
  assert.deepEqual(state.writes[0].menuIds, [])
})

test('旧角色详情晚到不能覆盖新角色或发起旧菜单请求', async () => {
  const old = deferred()
  const loaded = []
  const state = setup({ detail: id => id === 2 ? old.promise : Promise.resolve({ data: role(id) }),
    menuTree: async id => { loaded.push(id); return { menus: [], checkedKeys: [id] } } })
  const pending = state.openEdit(role(2))
  await state.openEdit(role(3))
  old.resolve({ data: role(2) })
  await pending
  await state.save()
  assert.deepEqual(loaded, [3])
  assert.equal(state.writes[0].roleId, 3)
  assert.deepEqual(state.writes[0].menuIds, [3])
})

test('关闭并重新打开后旧权限树不能覆盖新表单', async () => {
  const old = deferred()
  const state = setup({ menuTree: id => id === 2 ? old.promise : Promise.resolve({ menus: [], checkedKeys: [id] }) })
  const pending = state.openEdit(role(2))
  await Promise.resolve()
  state.dialogVisible.value = false
  await state.openEdit(role(3))
  old.resolve({ menus: [], checkedKeys: [2] })
  await pending
  await state.save()
  assert.equal(state.writes[0].roleId, 3)
  assert.deepEqual(state.writes[0].menuIds, [3])
})

test('详情加载失败不能用列表摘要覆盖角色授权', async () => {
  const state = setup({ detail: async () => { throw new Error('详情失败') } })
  await state.openEdit(role(2))
  await state.save()
  assert.equal(state.writes.length, 0)
})
