import { expect, test } from 'claude-code/testing'
import { numberingIssue } from '../hooks/checker.js'

test('numbering restarts after a heading are flagged', () => {
  expect(numberingIssue('## A\n1. x\n2. y\n\n## B\n1. z')).toContain('[HIGH]')
})

test('continuous numbering and a single list pass', () => {
  expect(numberingIssue('## A\n1. x\n2. y\n\n## B\n3. z')).toBe('')
  expect(numberingIssue('1. x\n2. y\n3. z')).toBe('')
})

test('a restart inside a code fence is ignored', () => {
  expect(numberingIssue('## A\n1. x\n```\n## B\n1. y\n```')).toBe('')
})
