import { computePosition, flip, offset, shift } from '@floating-ui/dom'
import { VueRenderer } from '@tiptap/vue-3'
import type { Editor, Range } from '@tiptap/core'
import type { SuggestionOptions, SuggestionProps, SuggestionKeyDownProps } from '@tiptap/suggestion'
import type { Component } from 'vue'

export interface MenuHandle { onKeyDown(event: KeyboardEvent): boolean }

/** Renders a suggestion list as a floating Vue component next to the caret. */
export function floatingRenderer<I>(component: Component): SuggestionOptions<I>['render'] {
  return () => {
    let renderer: VueRenderer | null = null
    let element: HTMLElement | null = null

    const place = async (props: SuggestionProps<I>) => {
      const rect = props.clientRect?.()
      if (!rect || !element) return
      const virtual = { getBoundingClientRect: () => rect }
      const { x, y } = await computePosition(virtual, element, {
        placement: 'bottom-start', strategy: 'fixed', middleware: [offset(6), flip(), shift({ padding: 8 })],
      })
      Object.assign(element.style, { left: x + 'px', top: y + 'px' })
    }

    return {
      onStart(props) {
        renderer = new VueRenderer(component, { props, editor: props.editor })
        element = renderer.element as HTMLElement
        element.style.position = 'fixed'
        element.style.zIndex = '60'
        document.body.appendChild(element)
        void place(props)
      },
      onUpdate(props) {
        renderer?.updateProps(props)
        void place(props)
      },
      onKeyDown(props: SuggestionKeyDownProps) {
        if (props.event.key === 'Escape') { element?.remove(); return true }
        return (renderer?.ref as MenuHandle | undefined)?.onKeyDown(props.event) ?? false
      },
      onExit() {
        element?.remove()
        renderer?.destroy()
        renderer = null
        element = null
      },
    }
  }
}

export interface CommandItem {
  title: string
  description?: string
  icon: string
  keywords?: string
  run: (editor: Editor, range: Range) => void
}
