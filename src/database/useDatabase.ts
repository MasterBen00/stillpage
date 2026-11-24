import { computed } from 'vue'
import { createPage, patchPage, rowsOf, store, trashPage } from '../store'
import type { DbView, OptionColor, PageMeta, PropType, PropValue, Property, Schema } from '../types'
import { convertValue, newId, normalize, option } from './db'

export function useDatabase(databaseId: () => string) {
  const page = computed(() => store.pages[databaseId()])
  const schema = computed(() => normalize(page.value?.schema))
  const rows = computed(() => rowsOf(databaseId()))

  function saveSchema(next: Schema) {
    void patchPage(databaseId(), { schema: next }).catch(() => {})
  }

  function updateProperty(property: Property) {
    saveSchema({ ...schema.value, properties: schema.value.properties.map(p => p.id === property.id ? property : p) })
  }

  function addProperty(type: PropType = 'text'): Property {
    const property: Property = { id: newId(), name: 'Property', type, ...(type === 'select' || type === 'multi_select' ? { options: [] } : {}) }
    saveSchema({ ...schema.value, properties: [...schema.value.properties, property] })
    return property
  }

  function removeProperty(id: string) {
    saveSchema({
      properties: schema.value.properties.filter(p => p.id !== id),
      views: schema.value.views.map(v => ({
        ...v, groupBy: v.groupBy === id ? undefined : v.groupBy,
        filters: v.filters.filter(f => f.prop !== id), sorts: v.sorts.filter(s => s.prop !== id),
      })),
    })
  }

  function setValue(row: PageMeta, prop: string, value: PropValue) {
    if (prop === 'title') void patchPage(row.id, { title: String(value ?? '') }).catch(() => {})
    else void patchPage(row.id, { props: { ...row.props, [prop]: value } }).catch(() => {})
  }

  function changeType(property: Property, type: PropType) {
    if (property.type === type) return
    const next: Property = { ...property, type, options: type === 'select' || type === 'multi_select' ? property.options ?? [] : undefined }
    for (const row of rows.value) {
      if (row.props[property.id] !== undefined) setValue(row, property.id, convertValue(row.props[property.id] ?? null, property, type))
    }
    saveSchema({
      ...schema.value,
      properties: schema.value.properties.map(p => p.id === property.id ? next : p),
      views: schema.value.views.map(v => ({ ...v, filters: v.filters.filter(f => f.prop !== property.id) })),
    })
  }

  function createOption(property: Property, name: string, color?: OptionColor) {
    const created = option(name, color)
    updateProperty({ ...property, options: [...(property.options ?? []), created] })
    return created
  }

  function removeOption(property: Property, id: string) {
    updateProperty({ ...property, options: (property.options ?? []).filter(o => o.id !== id) })
    for (const row of rows.value) {
      const value = row.props[property.id]
      if (value === id) setValue(row, property.id, null)
      else if (Array.isArray(value) && value.includes(id)) setValue(row, property.id, value.filter(v => v !== id))
    }
  }

  function recolor(property: Property, id: string, color: OptionColor) {
    updateProperty({ ...property, options: (property.options ?? []).map(o => o.id === id ? { ...o, color } : o) })
  }

  function addRow(props: Record<string, PropValue> = {}, title = '') {
    return createPage({ parent_id: databaseId(), title, props })
  }

  function updateView(view: DbView) {
    saveSchema({ ...schema.value, views: schema.value.views.map(v => v.id === view.id ? view : v) })
  }

  function addView(type: DbView['type']) {
    const groupBy = schema.value.properties.find(p => p.type === 'select')?.id
    const view: DbView = { id: newId(), name: type === 'board' ? 'Board' : 'Table', type, groupBy: type === 'board' ? groupBy : undefined, filters: [], sorts: [] }
    saveSchema({ ...schema.value, views: [...schema.value.views, view] })
    return view
  }

  function removeView(id: string) {
    if (schema.value.views.length <= 1) return
    saveSchema({ ...schema.value, views: schema.value.views.filter(v => v.id !== id) })
  }

  return {
    page, schema, rows, saveSchema, updateProperty, addProperty, removeProperty, changeType, createOption, removeOption,
    recolor, setValue, addRow, updateView, addView, removeView, trashRow: trashPage,
  }
}

export type DatabaseApi = ReturnType<typeof useDatabase>
