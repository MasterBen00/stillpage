export interface User { id: string; username: string }

export type PropType = 'text' | 'number' | 'select' | 'multi_select' | 'date' | 'checkbox' | 'url'
export type OptionColor = 'gray' | 'brown' | 'orange' | 'yellow' | 'green' | 'blue' | 'purple' | 'pink' | 'red'
export interface SelectOption { id: string; name: string; color: OptionColor }
export interface Property { id: string; name: string; type: PropType; options?: SelectOption[] }

export type FilterOp = 'contains' | 'equals' | 'not_equals' | 'is_empty' | 'not_empty' | 'checked' | 'unchecked' | 'gt' | 'lt'
export interface Filter { id: string; prop: string; op: FilterOp; value?: string }
export interface Sort { prop: string; dir: 'asc' | 'desc' }
export interface DbView { id: string; name: string; type: 'table' | 'board'; groupBy?: string; filters: Filter[]; sorts: Sort[] }
export interface Schema { properties: Property[]; views: DbView[] }

export type PropValue = string | number | boolean | string[] | null

export interface PageMeta {
  id: string
  parent_id: string | null
  kind: 'page' | 'database'
  title: string
  icon: string
  cover: string
  links: string[]
  props: Record<string, PropValue>
  schema: Partial<Schema>
  favorite: boolean
  position: number
  public_id: string | null
  version: number
  created_at: number
  updated_at: number
  deleted_at: number | null
}

export interface JSONContent { type?: string; attrs?: Record<string, unknown>; content?: JSONContent[]; text?: string; marks?: { type: string; attrs?: Record<string, unknown> }[] }
export interface FullPage extends PageMeta { content: JSONContent }
export interface PageVersion { id: number; saved_at: number }
