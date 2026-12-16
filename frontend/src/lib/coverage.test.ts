import { describe, expect, it } from 'vitest'
import type { TranscriptCue } from './projects'
import { lectureDuration, minuteRangesFromTimes } from './coverage'

const cues = Array.from({ length: 6 }, (_, minute) => ({
  start: minute * 60,
  duration: 60,
  text: `phụ đề ${minute}`,
}))

describe('lectureDuration', () => {
  it('uses the end of the last cue', () => {
    expect(lectureDuration(cues)).toBe(360)
    const one: TranscriptCue[] = [{ start: 12, duration: 3.5, text: 'x' }]
    expect(lectureDuration(one)).toBe(15.5)
  })
})

describe('minuteRangesFromTimes', () => {
  it('merges adjacent weak answers and drops out-of-range times', () => {
    expect(minuteRangesFromTimes([10, 70, 130, 999], 360)).toEqual([
      { start: 0, end: 180, minutes: 3 },
    ])
  })
})
