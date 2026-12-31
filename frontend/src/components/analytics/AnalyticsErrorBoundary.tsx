import { Component, type ErrorInfo, type ReactNode } from 'react'
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
  errorMessage: string
}

export class AnalyticsErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, errorMessage: '' }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, errorMessage: error?.message || 'Unexpected rendering error' }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Aqivo Analytics route error:', error, info)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-lg border border-rose-200 dark:border-rose-500/30 bg-white dark:bg-[#101A2B] p-6 text-center space-y-3">
          <ExclamationTriangleIcon className="mx-auto size-8 text-rose-500" />
          <div>
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white">
              Something went wrong in this workspace
            </h2>
            <p className="mt-1 text-xs text-[#718096] dark:text-slate-400">{this.state.errorMessage}</p>
          </div>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, errorMessage: '' })}
            className="rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white px-4 py-1.5 text-xs font-medium"
          >
            Retry View
          </button>
        </div>
      )
    }
    return this.props.children
  }
}
