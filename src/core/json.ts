/** Values accepted from JSON.parse, restricted to finite JavaScript numbers. */
export type JsonValue = null | boolean | number | string | JsonValue[] | JsonObject
export interface JsonObject {
  [name: string]: JsonValue
}
export type JsonPath = readonly string[]
export type ValueSlot =
  { readonly present: false } | { readonly present: true; readonly value: JsonValue }
export const MISSING: ValueSlot = Object.freeze({ present: false })

export function jsonType(
  value: JsonValue,
): 'null' | 'boolean' | 'number' | 'string' | 'array' | 'object' {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  if (typeof value === 'object') return 'object'
  if (typeof value === 'number') return 'number'
  return typeof value === 'string' ? 'string' : 'boolean'
}

export function isJsonObject(value: JsonValue): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function toPointer(path: JsonPath): string {
  return path.map((part) => '/' + part.replaceAll('~', '~0').replaceAll('/', '~1')).join('')
}

export function fromPointer(pointer: string): string[] {
  if (pointer === '') return []
  if (!pointer.startsWith('/') || /~(?![01])/.test(pointer)) {
    throw new TypeError('Invalid JSON Pointer ' + JSON.stringify(pointer))
  }
  return pointer
    .slice(1)
    .split('/')
    .map((part) => part.replaceAll('~1', '/').replaceAll('~0', '~'))
}

/** Includes equality. Compare segments so /a cannot accidentally contain /ab. */
export function isPathPrefix(prefix: JsonPath, path: JsonPath): boolean {
  return prefix.length <= path.length && prefix.every((part, index) => path[index] === part)
}

function isArrayIndex(key: string): boolean {
  return /^(0|[1-9]\d*)$/.test(key) && Number(key) < 0xffffffff
}

export function childSlot(parent: ValueSlot, key: string): ValueSlot {
  if (!parent.present) return MISSING
  const value = parent.value
  if (Array.isArray(value)) {
    if (!isArrayIndex(key) || !Object.hasOwn(value, key)) return MISSING
    return { present: true, value: value[Number(key)]! }
  }
  if (isJsonObject(value) && Object.hasOwn(value, key)) return { present: true, value: value[key]! }
  return MISSING
}

export function getSlot(root: JsonValue, path: JsonPath): ValueSlot {
  let slot: ValueSlot = { present: true, value: root }
  for (const key of path) {
    slot = childSlot(slot, key)
    if (!slot.present) break
  }
  return slot
}

// A JSON object can originate in another browser window or JavaScript realm.
function isPlainObjectPrototype(prototype: object | null): boolean {
  if (prototype === null || prototype === Object.prototype) return true
  if (Object.getPrototypeOf(prototype) !== null) return false
  const constructor = Object.getOwnPropertyDescriptor(prototype, 'constructor')?.value
  return (
    typeof constructor === 'function' &&
    Function.prototype.toString.call(constructor) === Function.prototype.toString.call(Object)
  )
}

/**
 * Do not call getters or toJSON hooks while validating. Repeated references
 * to a plain value are valid at independent paths. Ancestor cycles are not.
 */
export function validateJson(input: unknown): asserts input is JsonValue {
  type Visit = { value: unknown; path: JsonPath; exit?: false } | { value: object; exit: true }
  const stack: Visit[] = [{ value: input, path: [] }]
  const active = new WeakSet<object>()
  while (stack.length) {
    const visit = stack.pop()!
    if (visit.exit) {
      active.delete(visit.value)
      continue
    }
    const { value, path } = visit
    function reject(reason: string, at: JsonPath = path): never {
      throw new TypeError('Invalid JSON at ' + JSON.stringify(toPointer(at)) + ': ' + reason)
    }
    if (value === null || typeof value === 'string' || typeof value === 'boolean') continue
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) reject('expected a finite number')
      continue
    }
    if (typeof value !== 'object') return reject('unsupported ' + typeof value)
    if (active.has(value)) reject('cyclic reference')
    const array = Array.isArray(value)
    const prototype = Object.getPrototypeOf(value)
    const plain = array
      ? prototype === Array.prototype ||
        (Array.isArray(prototype) && isPlainObjectPrototype(Object.getPrototypeOf(prototype)))
      : isPlainObjectPrototype(prototype)
    if (!plain) {
      reject('expected a plain JSON object or array')
    }
    active.add(value)
    stack.push({ value, exit: true })
    const names = Reflect.ownKeys(value)
    // Exactly one own index per array element, in addition to "length".
    if (array && names.length !== value.length + 1) reject('sparse array or extra array properties')
    for (const key of names) {
      if (typeof key !== 'string') return reject('symbol keys are unsupported')
      if (array && key === 'length') continue
      const childPath = [...path, key]
      if (array && !isArrayIndex(key)) reject('invalid array property', childPath)
      const descriptor = Object.getOwnPropertyDescriptor(value, key)!
      if (!descriptor.enumerable || !Object.hasOwn(descriptor, 'value')) {
        reject('expected an enumerable data property', childPath)
      }
      stack.push({ value: descriptor.value, path: childPath })
    }
  }
}

export function compactValue(slot: ValueSlot): string {
  if (!slot.present) return 'Missing'
  const value = slot.value
  if (Array.isArray(value)) return '[' + value.length + (value.length === 1 ? ' item]' : ' items]')
  if (isJsonObject(value)) {
    const size = Object.keys(value).length
    return '{' + size + (size === 1 ? ' property}' : ' properties}')
  }
  if (value === '') return '""'
  if (typeof value === 'string') return value
  return String(value)
}
