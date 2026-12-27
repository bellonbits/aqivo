/**
 * Google WebMCP (Web Model Context Protocol) integration helper.
 * Supports both `document.modelContext` (current W3C/Chrome spec) and
 * `navigator.modelContext` (early preview fallback).
 */

export interface WebMCPToolDefinition<TArgs = Record<string, unknown>> {
  name: string
  description: string
  inputSchema: {
    type: 'object'
    properties: Record<string, unknown>
    required?: string[]
  }
  execute: (args: TArgs) => Promise<string | Record<string, unknown>> | string | Record<string, unknown>
}

export interface ModelContextLike {
  registerTool?: (tool: WebMCPToolDefinition<any>) => void
  unregisterTool?: (name: string) => void
  provideContext?: (ctx: { tools?: WebMCPToolDefinition<any>[] }) => void
  clearContext?: () => void
}

declare global {
  interface Document {
    modelContext?: ModelContextLike
  }
  interface Navigator {
    modelContext?: ModelContextLike
  }
}

export function getModelContext(): ModelContextLike | undefined {
  if (typeof window === 'undefined') return undefined
  return document.modelContext ?? navigator.modelContext
}

export function isWebMCPAvailable(): boolean {
  const ctx = getModelContext()
  return Boolean(ctx && typeof ctx.registerTool === 'function')
}

export function registerWebMCPTools(tools: WebMCPToolDefinition<any>[]): () => void {
  const ctx = getModelContext()
  if (!ctx || typeof ctx.registerTool !== 'function') {
    return () => {}
  }

  const registeredNames: string[] = []
  for (const tool of tools) {
    try {
      ctx.registerTool({
        ...tool,
        execute: async (args: any) => {
          const result = await tool.execute(args ?? {})
          return typeof result === 'string' ? result : JSON.stringify(result)
        },
      })
      registeredNames.push(tool.name)
    } catch {
      // Ignore duplicate or unsupported tool registration errors in preview builds
    }
  }

  return () => {
    if (typeof ctx.unregisterTool === 'function') {
      for (const name of registeredNames) {
        try {
          ctx.unregisterTool(name)
        } catch {
          // Ignore cleanup errors
        }
      }
    }
  }
}
