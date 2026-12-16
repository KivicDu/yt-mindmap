/** A merged range of adjacent minute buckets, in seconds. */
export interface MinuteRange {
  start: number
  end: number
  minutes: number
}

function timed(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

/** Lecture length from the cues; a saved project carries no separate duration. */
export function lectureDuration(cues: Array<{ start: number; duration: number }>): number {
  return cues.reduce(
    (latest, cue) => Math.max(latest, cue.start + Math.max(0, cue.duration || 0)),
    0,
  )
}

/** Merge a set of minute buckets into contiguous ranges. */
function rangesFromBuckets(buckets: Set<number>): MinuteRange[] {
  if (buckets.size === 0) return []
  const ranges: MinuteRange[] = []
  let first = -1
  let last = -1
  const flush = () => {
    if (first >= 0) {
      ranges.push({ start: first * 60, end: (last + 1) * 60, minutes: last - first + 1 })
    }
    first = -1
    last = -1
  }

  const ordered = [...buckets].sort((a, b) => a - b)
  for (const minute of ordered) {
    if (first >= 0 && minute === last + 1) {
      last = minute
    } else {
      flush()
      first = minute
      last = minute
    }
  }
  flush()
  return ranges
}

/** Buckets containing at least one of the given times (used for weak ranges). */
export function minuteRangesFromTimes(times: number[], duration: number): MinuteRange[] {
  const buckets = new Set<number>()
  for (const time of times) {
    if (timed(time) && time < duration) buckets.add(Math.floor(time / 60))
  }
  return rangesFromBuckets(buckets)
}
