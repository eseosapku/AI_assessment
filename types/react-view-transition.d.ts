/**
 * `ViewTransition` for the installed React 18 types.
 *
 * package.json pins react 18 and @types/react 18.3, but the app router renders
 * with Next's bundled React canary, which exports `ViewTransition` and
 * `addTransitionType` (node_modules/next/dist/docs/01-app/02-guides/view-transitions.md).
 * This declares the part of that API the app uses, shaped as React's own
 * canary types declare it. Drop this file when @types/react moves to 19.
 */
export {}

declare module 'react' {
  /** A view-transition class: 'auto' is the browser's crossfade, 'none' turns the animation off. */
  type ViewTransitionClassName = 'auto' | 'none' | (string & {})
  /** One class for every transition, or one per transition type, with `default` for the rest. */
  type ViewTransitionClass = ViewTransitionClassName | Record<'default' | (string & {}), ViewTransitionClassName>

  interface ViewTransitionInstance {
    name: string
  }

  interface ViewTransitionProps {
    children?: ReactNode | undefined
    /** Pairs this boundary with one of the same name on the other page, so the element morphs. */
    name?: 'auto' | (string & {}) | undefined
    default?: ViewTransitionClass | undefined
    enter?: ViewTransitionClass | undefined
    exit?: ViewTransitionClass | undefined
    update?: ViewTransitionClass | undefined
    share?: ViewTransitionClass | undefined
    onEnter?: ((instance: ViewTransitionInstance, types: string[]) => void | (() => void)) | undefined
    onExit?: ((instance: ViewTransitionInstance, types: string[]) => void | (() => void)) | undefined
    onUpdate?: ((instance: ViewTransitionInstance, types: string[]) => void | (() => void)) | undefined
    onShare?: ((instance: ViewTransitionInstance, types: string[]) => void | (() => void)) | undefined
  }

  const ViewTransition: ExoticComponent<ViewTransitionProps>
  function addTransitionType(type: string): void
}
