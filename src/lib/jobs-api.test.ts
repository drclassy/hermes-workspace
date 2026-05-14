import { describe, expect, it } from 'vitest'
import {
  buildJobMutationPayload,
  findJobById,
  getJobErrorText,
  getLatestJobOutputText,
  isFailedJobState,
  isTerminalJobState,
  normalizeDeliver,
  normalizeJobState,
  normalizeJobsResponse,
} from './jobs-api'
import type { HermesJob, JobOutput } from './jobs-api'

const job = {
  id: 'job-1',
  name: 'Example job',
  prompt: 'Run the example job',
  schedule: {},
  enabled: true,
  state: 'scheduled',
} satisfies HermesJob

describe('normalizeJobsResponse', () => {
  it('accepts dashboard cron jobs returned as a top-level array', () => {
    expect(normalizeJobsResponse([job])).toEqual([job])
  })

  it('accepts gateway jobs returned in an object wrapper', () => {
    expect(normalizeJobsResponse({ jobs: [job] })).toEqual([job])
  })

  it('falls back to an empty list for unexpected payloads', () => {
    expect(normalizeJobsResponse({ jobs: null })).toEqual([])
  })
})

describe('job helpers', () => {
  it('finds jobs by id', () => {
    expect(findJobById([job], 'job-1')).toEqual(job)
    expect(findJobById([job], 'missing')).toBeNull()
    expect(findJobById([job], null)).toBeNull()
  })

  it('normalizes and classifies job states', () => {
    expect(normalizeJobState(' Running ')).toBe('running')
    expect(isFailedJobState('errored')).toBe(true)
    expect(isFailedJobState('running')).toBe(false)
    expect(isTerminalJobState('success')).toBe(true)
    expect(isTerminalJobState('done')).toBe(true)
    expect(isTerminalJobState('scheduled')).toBe(false)
  })

  it('returns the latest non-empty job output text', () => {
    const outputs: Array<JobOutput> = [
      { filename: 'a.log', timestamp: '2026-04-30T12:00:00Z', content: 'older run', size: 9 },
      { filename: 'b.log', timestamp: '2026-04-30T12:05:00Z', content: '   ', size: 3 },
      { filename: 'c.log', timestamp: '2026-04-30T12:10:00Z', content: 'newest run', size: 10 },
    ]

    expect(getLatestJobOutputText(outputs)).toBe('newest run')
  })

  it('prefers explicit job error text', () => {
    expect(getJobErrorText({ ...job, last_run_error: '  boom  ' })).toBe('boom')
    expect(getJobErrorText({ ...job, last_run_error: null, error: 'oops' })).toBe('oops')
    expect(getJobErrorText(null)).toBeNull()
  })
})


describe('job mutation payloads', () => {
  it('sends prompt as input for Hermes cron APIs that require an input string', () => {
    expect(
      buildJobMutationPayload({
        name: 'Daily summary',
        schedule: 'every 30m',
        prompt: 'summarize the latest notes',
        deliver: 'local',
      }),
    ).toEqual({
      name: 'Daily summary',
      schedule: 'every 30m',
      prompt: 'summarize the latest notes',
      input: 'summarize the latest notes',
      deliver: 'local',
    })
  })

  it('normalizes array delivery state to the first string target', () => {
    expect(
      buildJobMutationPayload({
        name: 'Daily summary',
        schedule: 'every 30m',
        prompt: 'summarize the latest notes',
        deliver: ['local'],
      }),
    ).toMatchObject({ deliver: 'local' })
  })

  it('falls back to local delivery and does not submit unsupported skills fields', () => {
    expect(
      buildJobMutationPayload({
        name: 'Daily summary',
        schedule: 'every 30m',
        prompt: 'summarize the latest notes',
        deliver: [],
        skills: ['research'],
        skillsInput: 'research',
      }),
    ).toEqual({
      name: 'Daily summary',
      schedule: 'every 30m',
      prompt: 'summarize the latest notes',
      input: 'summarize the latest notes',
      deliver: 'local',
    })
  })

  it('coerces delivery aliases into the backend string field', () => {
    expect(normalizeDeliver(['telegram', 'local'])).toBe('telegram')
    expect(normalizeDeliver(' discord ')).toBe('discord')
    expect(normalizeDeliver(null)).toBe('local')
  })
})
