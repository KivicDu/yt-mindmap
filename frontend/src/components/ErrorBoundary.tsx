import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import ErrorScreen from './ErrorScreen'

interface Props {
  children: ReactNode
}

interface State {
  error: Error | null
}

/**
 * Last line of defence against a render crash: without it React unmounts the
 * whole tree and the visitor sees a blank page.
 */
class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unhandled render error', error, info.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children

    return <ErrorScreen />
  }
}

export default ErrorBoundary
