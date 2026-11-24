import type { DbView, Filter, FilterOp, OptionColor, PropType, PropValue, Property, Schema, SelectOption } from '../types'

export const TITLE = 'title'
export const colors: OptionColor[] = ['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red']

export const typeLabels: Record<PropType, string> = {
  text: 'Text', number: 'Number', select: 'Select', multi_select: 'Multi-select', date: 'Date', checkbox: 'Checkbox', url: 'URL',
}

const shortId = () => Math.random().toString(36).slice(2, 10)
export const newId = shortId

export function option(name: string, color?: OptionColor): SelectOption {
  return { id: shortId(), name, color: color ?? colors[Math.floor(Math.random() * colors.length)]! }
}

export function defaultSchema(): Schema {
  const status: Property = {
    id: 'status', name: 'Status', type: 'select',
    options: [option('Not started', 'gray'), option('In progress', 'blue'), option('Done', 'green')],
  }
  return {
    properties: [status, { id: 'tags', name: 'Tags', type: 'multi_select', options: [] }, { id: 'date', name: 'Date', type: 'date' }],
    views: [
      { id: 'table', name: 'Table', type: 'table', filters: [], sorts: [] },
      { id: 'board', name: 'Board', type: 'board', groupBy: 'status', filters: [], sorts: [] },
    ],
  }
}

/** Fills gaps in schemas saved by older versions or edited by hand. */
export function normalize(schema: Partial<Schema> | undefined): Schema {
  const properties = Array.isArray(schema?.properties) ? schema.properties : []
  const views = Array.isArray(schema?.views) && schema.views.length ? schema.views : [{ id: 'table', name: 'Table', type: 'table' as const, filters: [], sorts: [] }]
  return { properties, views: views.map(view => ({ ...view, filters: view.filters ?? [], sorts: view.sorts ?? [] })) }
}

export interface RowLike { id: string; title: string; props: Record<string, PropValue>; position: number; created_at: number }

export function valueOf(row: RowLike, prop: string): PropValue {
  return prop === TITLE ? row.title : row.props[prop] ?? null
}

export function isEmpty(value: PropValue) {
  return value === null || value === '' || value === false || (Array.isArray(value) && value.length === 0)
}

/** Text a value displays as, used for "contains" and sorting. */
export function displayText(value: PropValue, property?: Property): string {
  if (value === null || value === undefined) return ''
  if (Array.isArray(value)) return value.map(id => property?.options?.find(o => o.id === id)?.name ?? '').join(', ')
  if (property?.type === 'select') return property.options?.find(o => o.id === value)?.name ?? ''
  return String(value)
}

export function opsFor(type: PropType | 'title'): FilterOp[] {
  switch (type) {
    case 'checkbox': return ['checked', 'unchecked']
    case 'number': return ['equals', 'not_equals', 'gt', 'lt', 'is_empty', 'not_empty']
    case 'date': return ['equals', 'gt', 'lt', 'is_empty', 'not_empty']
    case 'select': return ['equals', 'not_equals', 'is_empty', 'not_empty']
    case 'multi_select': return ['contains', 'is_empty', 'not_empty']
    default: return ['contains', 'equals', 'not_equals', 'is_empty', 'not_empty']
  }
}

export const opLabels: Record<FilterOp, string> = {
  contains: 'contains', equals: 'is', not_equals: 'is not', is_empty: 'is empty', not_empty: 'is not empty',
  checked: 'is checked', unchecked: 'is unchecked', gt: 'is after / above', lt: 'is before / below',
}

export function matches(row: RowLike, filter: Filter, properties: Property[]): boolean {
  const property = properties.find(p => p.id === filter.prop)
  if (filter.prop !== TITLE && !property) return true
  const value = valueOf(row, filter.prop)
  const wanted = (filter.value ?? '').trim()
  const type = property?.type ?? 'text'
  switch (filter.op) {
    case 'is_empty': return isEmpty(value)
    case 'not_empty': return !isEmpty(value)
    case 'checked': return value === true
    case 'unchecked': return value !== true
  }
  if (!wanted) return true // an unfinished filter does not hide rows
  if (type === 'multi_select') return Array.isArray(value) && value.includes(wanted)
  if (type === 'select') return filter.op === 'equals' ? value === wanted : value !== wanted
  if (type === 'number') {
    const a = typeof value === 'number' ? value : Number.NaN
    const b = Number(wanted)
    if (filter.op === 'gt') return a > b
    if (filter.op === 'lt') return a < b
    if (filter.op === 'equals') return a === b
    return a !== b
  }
  const text = displayText(value, property).toLowerCase()
  const needle = wanted.toLowerCase()
  if (filter.op === 'contains') return text.includes(needle)
  if (filter.op === 'equals') return text === needle
  if (filter.op === 'not_equals') return text !== needle
  if (filter.op === 'gt') return text !== '' && text > needle
  if (filter.op === 'lt') return text !== '' && text < needle
  return true
}

function compare(a: PropValue, b: PropValue, property?: Property): number {
  // Empty values sort last in both directions, like Notion.
  if (isEmpty(a) && isEmpty(b)) return 0
  if (isEmpty(a)) return 1
  if (isEmpty(b)) return -1
  if (property?.type === 'number') return (a as number) - (b as number)
  if (property?.type === 'checkbox') return Number(b) - Number(a)
  if (property?.type === 'select') {
    const order = property.options?.map(o => o.id) ?? []
    return order.indexOf(a as string) - order.indexOf(b as string)
  }
  return displayText(a, property).localeCompare(displayText(b, property), undefined, { numeric: true, sensitivity: 'base' })
}

export function applyView<R extends RowLike>(rows: R[], view: DbView, properties: Property[]): R[] {
  const kept = rows.filter(row => view.filters.every(filter => matches(row, filter, properties)))
  return kept.sort((x, y) => {
    for (const sort of view.sorts) {
      const property = properties.find(p => p.id === sort.prop)
      const a = valueOf(x, sort.prop)
      const b = valueOf(y, sort.prop)
      if (isEmpty(a) !== isEmpty(b)) return isEmpty(a) ? 1 : -1
      const result = compare(a, b, property)
      if (result) return sort.dir === 'asc' ? result : -result
    }
    return x.position - y.position || x.created_at - y.created_at
  })
}

/** Converts a stored value when a property changes type, keeping what still makes sense. */
export function convertValue(value: PropValue, from: Property, to: PropType): PropValue {
  if (isEmpty(value)) return null
  const text = displayText(value, from)
  switch (to) {
    case 'number': { const n = Number.parseFloat(text); return Number.isFinite(n) ? n : null }
    case 'checkbox': return value === true || /^(true|yes|done|1)$/i.test(text)
    case 'date': return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null
    case 'select': return from.type === 'multi_select' && Array.isArray(value) ? value[0] ?? null : from.type === 'select' ? value : null
    case 'multi_select': return from.type === 'select' ? [value as string] : from.type === 'multi_select' ? value : null
    default: return text
  }
}

export function formatDate(value: PropValue) {
  if (typeof value !== 'string' || !value) return ''
  const date = new Date(value + 'T00:00:00')
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}
