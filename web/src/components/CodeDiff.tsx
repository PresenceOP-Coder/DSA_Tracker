import { useMemo } from 'react'

interface DiffLine {
  kind: 'context' | 'add' | 'del'
  text: string
  oldLine: number | null
  newLine: number | null
}

function computeLineDiff(before: string, after: string): DiffLine[] {
  const a = before === '' ? [] : before.split('\n')
  const b = after === '' ? [] : after.split('\n')
  const m = a.length
  const n = b.length

  // Guard against huge snippets causing O(m*n) lag.
  if (m * n > 250000) {
    const fallback: DiffLine[] = []
    a.forEach((line, i) => fallback.push({ kind: 'del', text: line, oldLine: i + 1, newLine: null }))
    b.forEach((line, j) => fallback.push({ kind: 'add', text: line, oldLine: null, newLine: j + 1 }))
    return fallback
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0))
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? 1 + dp[i + 1][j + 1] : Math.max(dp[i + 1][j], dp[i][j + 1])
    }
  }

  const lines: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      lines.push({ kind: 'context', text: a[i], oldLine: i + 1, newLine: j + 1 })
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      lines.push({ kind: 'del', text: a[i], oldLine: i + 1, newLine: null })
      i++
    } else {
      lines.push({ kind: 'add', text: b[j], oldLine: null, newLine: j + 1 })
      j++
    }
  }
  while (i < m) {
    lines.push({ kind: 'del', text: a[i], oldLine: i + 1, newLine: null })
    i++
  }
  while (j < n) {
    lines.push({ kind: 'add', text: b[j], oldLine: null, newLine: j + 1 })
    j++
  }
  return lines
}

interface CodeDiffProps {
  failedCode: string
  finalCode: string
}

export function CodeDiff({ failedCode, finalCode }: CodeDiffProps) {
  const lines = useMemo(() => computeLineDiff(failedCode, finalCode), [failedCode, finalCode])

  if (!failedCode && !finalCode) {
    return null
  }

  if (!failedCode || !finalCode) {
    const label = failedCode ? 'Failed code' : 'Final code'
    const content = failedCode || finalCode
    return (
      <div className="code-block-wrap">
        <div className="code-block-header">{label}</div>
        <pre className="code-pre">{content}</pre>
      </div>
    )
  }

  return (
    <div className="code-block-wrap">
      <div className="code-block-header">
        <span>Failed → Final Code Diff</span>
        <span className="diff-legend">
          <span className="diff-badge del">- failed</span>
          <span className="diff-badge add">+ final</span>
        </span>
      </div>
      <div className="diff-table" role="region" aria-label="Code diff">
        {lines.map((line, idx) => (
          <div key={idx} className={`diff-row diff-${line.kind}`}>
            <span className="diff-num">{line.oldLine ?? ''}</span>
            <span className="diff-num">{line.newLine ?? ''}</span>
            <span className="diff-sign">
              {line.kind === 'add' ? '+' : line.kind === 'del' ? '-' : ' '}
            </span>
            <span className="diff-text">{line.text || ' '}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
