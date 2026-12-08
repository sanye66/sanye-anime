import type { SourceContext, SourceHit, SourceSearchResult } from './source'

export type AggregateSourceStatus = 'queued' | 'searching' | 'success' | 'empty' | 'partial' | 'failed' | 'invalid' | 'timeout' | 'cancelled'
export interface AggregateSourceState { key: string; name: string; status: AggregateSourceStatus; count: number }
export interface AggregateSource { key: string; name: string; context: SourceContext & { sourceIndex: number } }
export interface AggregateSearchResult extends SourceSearchResult { sources: AggregateSourceState[] }

export async function searchAggregate(options: {
  sources: AggregateSource[]
  keyword: string
  signal: AbortSignal
  timeoutMs?: number
  search(source: AggregateSource): Promise<SourceSearchResult>
  cancel?(source: AggregateSource): void
  progress?(result: AggregateSearchResult): void
}): Promise<AggregateSearchResult> {
  const states = options.sources.map(source => ({ key: source.key, name: source.name, status: 'queued' as AggregateSourceStatus, count: 0 }))
  const hits: SourceHit[] = []
  let cursor = 0
  const snapshot = (): AggregateSearchResult => ({
    hits: [...hits], sources: states.map(state => ({ ...state })), total: states.length,
    completed: states.filter(state => state.status !== 'queued' && state.status !== 'searching').length,
    warnings: states.filter(state => ['partial', 'failed', 'invalid', 'timeout', 'cancelled'].includes(state.status)).map(state => `${state.name}: ${state.status}`),
  })
  const publish = () => options.progress?.(snapshot())
  publish()
  async function worker() {
    while (cursor < options.sources.length && !options.signal.aborted) {
      const position = cursor++
      const source = options.sources[position]!
      const state = states[position]!
      state.status = 'searching'
      publish()
      let timer: ReturnType<typeof setTimeout> | undefined
      let abort: () => void = () => {}
      try {
        const result = await Promise.race([
          Promise.resolve().then(() => options.signal.aborted ? Promise.reject(new Error('cancelled')) : options.search(source)),
          new Promise<never>((_, reject) => {
            abort = () => { options.cancel?.(source); reject(new Error('cancelled')) }
            options.signal.addEventListener('abort', abort, { once: true })
            timer = setTimeout(() => { options.cancel?.(source); reject(new Error('timeout')) }, options.timeoutMs ?? 12_000)
          }),
        ])
        if (options.signal.aborted) throw new Error('cancelled')
        if (result.hits.some(hit => hit.sourceIndex !== undefined && hit.sourceIndex !== source.context.sourceIndex)) throw new Error('invalid-source')
        const sourceHits = result.hits.map(hit => ({ ...hit, sourceName: source.name, sourceIndex: source.context.sourceIndex, sourceContext: source.context }))
        hits.push(...sourceHits)
        state.count = sourceHits.length
        state.status = result.warnings?.length || (result.total !== undefined && result.completed !== result.total) ? 'partial' : sourceHits.length ? 'success' : 'empty'
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : String(cause)
        state.status = options.signal.aborted ? 'cancelled'
          : message === 'timeout' ? 'timeout'
            : message === 'invalid-source' || /JSONPath|API 来源|来源规则|订阅规则|格式无效|契约|sourceTemplate|选择器/i.test(message) ? 'invalid' : 'failed'
      } finally {
        clearTimeout(timer)
        options.signal.removeEventListener('abort', abort)
      }
      publish()
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, options.sources.length) }, worker))
  for (const state of states) if (state.status === 'queued') state.status = 'cancelled'
  publish()
  return snapshot()
}
