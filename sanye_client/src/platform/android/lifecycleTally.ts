export type AndroidPlaybackOwner = 'webHls' | 'media3' | 'systemPlayback' | 'enhancement' | 'retainedNative'

interface OwnerCounts {
  opened: number
  closed: number
  active: number
  maxActive: number
}

/**
 * 只统计播放器生命周期所有权，不参与开关决策。每个 open 返回幂等 release，
 * 用于发现切集、前后台、PiP 和页面卸载后的重复播放或监听器残留。
 */
export class AndroidLifecycleTally {
  private readonly owners = new Map<AndroidPlaybackOwner, OwnerCounts>()

  open(owner: AndroidPlaybackOwner) {
    const counts = this.count(owner)
    counts.opened += 1
    counts.active += 1
    counts.maxActive = Math.max(counts.maxActive, counts.active)
    let released = false
    return () => {
      if (released) return
      released = true
      counts.closed += 1
      counts.active = Math.max(0, counts.active - 1)
    }
  }

  snapshot() {
    return Object.fromEntries([...this.owners.entries()].map(([owner, counts]) => [owner, { ...counts }])) as
      Record<AndroidPlaybackOwner, OwnerCounts>
  }

  reset() { this.owners.clear() }

  private count(owner: AndroidPlaybackOwner) {
    let counts = this.owners.get(owner)
    if (!counts) {
      counts = { opened: 0, closed: 0, active: 0, maxActive: 0 }
      this.owners.set(owner, counts)
    }
    return counts
  }
}

export const androidLifecycleTally = new AndroidLifecycleTally()
