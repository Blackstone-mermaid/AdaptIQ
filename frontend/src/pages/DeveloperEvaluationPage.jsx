import { useEffect, useState } from 'react'
import api from '../services/api'
import { Card, PageSkeleton } from '../components/ui'

export default function DeveloperEvaluationPage() {
  const [metrics, setMetrics] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api.get('/developer/evaluation/metrics')
      .then(response => setMetrics(response.data))
      .catch(err => setError(err.response?.data?.detail || 'Developer access required'))
  }, [])

  if (!metrics && !error) return <PageSkeleton cards={4}/>
  if (error) return <div style={{ padding:24 }}>{error}</div>

  const items = [
    ['Evaluated requests', metrics.evaluated_requests],
    ['Invalid output rate', metrics.invalid_output_rate == null ? 'No observations' : `${(metrics.invalid_output_rate * 100).toFixed(1)}%`],
    ['Citation precision', metrics.citation_precision == null ? 'No observations' : metrics.citation_precision.toFixed(3)],
    ['Average latency', metrics.average_latency_ms == null ? 'No observations' : `${metrics.average_latency_ms.toFixed(1)} ms`],
    ['P95 latency', metrics.p95_latency_ms == null ? 'Not enough observations' : `${metrics.p95_latency_ms.toFixed(1)} ms`],
    ['Provider failures', metrics.provider_failures],
    ['Input tokens', metrics.input_tokens],
    ['Output tokens', metrics.output_tokens],
  ]

  return (
    <div style={{ padding:24 }}>
      <h1 style={{ marginTop:0 }}>AI Evaluation & Observability</h1>
      <p style={{ color:'var(--text-muted)' }}>Actual recorded measurements. No observed metric is represented by invented or seeded data.</p>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(220px,1fr))',gap:12 }}>
        {items.map(([label,value]) => (
          <Card key={label}>
            <div style={{ color:'var(--text-muted)',fontSize:'0.78rem' }}>{label}</div>
            <div style={{ fontWeight:700,fontSize:'1.15rem',marginTop:6 }}>{value}</div>
          </Card>
        ))}
      </div>
      <Card style={{ marginTop:12 }}>
        <h3>RAG retrieval metrics</h3>
        {Object.entries(metrics.rag_retrieval_metrics).map(([name,value]) => (
          <div key={name} style={{ display:'flex',justifyContent:'space-between',padding:'5px 0' }}>
            <span>{name}</span><strong>{value == null ? 'No observations' : value.toFixed(3)}</strong>
          </div>
        ))}
      </Card>
    </div>
  )
}
