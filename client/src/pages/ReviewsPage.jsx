import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Star, X, CheckCircle2, Phone } from 'lucide-react'
import { format } from 'date-fns'
import api from '../lib/api'

function StarRating({ rating, size = 14 }) {
  return (
    <div className="flex gap-0.5" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map(n => (
        <Star
          key={n}
          size={size}
          className={n <= rating ? 'text-amber-400 fill-amber-400' : 'text-slate-300 dark:text-slate-600'}
        />
      ))}
    </div>
  )
}

const FILTERS = [
  { id: 'all', label: 'All reviews' },
  { id: '5', label: '5 ★' },
  { id: '4', label: '4 ★' },
  { id: 'low', label: '3 ★ & below' },
]

export default function ReviewsPage() {
  const [filter, setFilter] = useState('all')
  const [selectedReview, setSelectedReview] = useState(null)

  useEffect(() => {
    if (!selectedReview) return
    const onKey = (e) => { if (e.key === 'Escape') setSelectedReview(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedReview])

  const { data, isLoading } = useQuery({
    queryKey: ['reviews'],
    queryFn: () => api.get('/reviews').then(r => r.data),
  })

  const reviews = data?.reviews || []
  const avg = reviews.length ? (reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1) : null

  const filtered = useMemo(() => {
    if (filter === '5') return reviews.filter(r => r.rating === 5)
    if (filter === '4') return reviews.filter(r => r.rating === 4)
    if (filter === 'low') return reviews.filter(r => r.rating <= 3)
    return reviews
  }, [reviews, filter])

  return (
    <div className="page-wrap page-narrow">
      <div className="page-heading">
        <div>
          <h1>Reviews</h1>
          <p>{reviews.length} customer {reviews.length === 1 ? 'review' : 'reviews'} collected.</p>
        </div>
        {avg && (
          <div className="card text-center px-6 py-3">
            <p className="text-3xl font-bold tabular-nums" style={{ color: 'var(--ink)' }}>{avg}</p>
            <div className="flex justify-center mt-1"><StarRating rating={Math.round(Number(avg))} /></div>
            <p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>Average rating</p>
          </div>
        )}
      </div>

      {reviews.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-5">
          {FILTERS.map(f => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                filter === f.id
                  ? 'bg-teal-600 text-white border-teal-600 dark:bg-teal-500 dark:text-slate-950 dark:border-teal-500'
                  : 'hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
              style={filter === f.id ? undefined : { borderColor: 'var(--line)', color: 'var(--ink-secondary)' }}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}

      <div className="space-y-4">
        {isLoading && [...Array(3)].map((_, i) => (
          <div key={i} className="skeleton h-24 rounded-2xl" />
        ))}

        {!isLoading && filtered.map(review => (
          <button
            key={review.id}
            type="button"
            onClick={() => setSelectedReview(review)}
            className="card w-full text-left hover:border-teal-400 transition-all cursor-pointer"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300 font-bold flex items-center justify-center flex-shrink-0">
                  {review.leads?.name?.[0]?.toUpperCase() || '?'}
                </div>
                <div className="min-w-0">
                  <p className="font-semibold truncate" style={{ color: 'var(--ink)' }}>{review.leads?.name || review.leads?.phone}</p>
                  <p className="text-xs truncate" style={{ color: 'var(--muted)' }}>{review.bookings?.service_type || 'Service visit'}</p>
                </div>
              </div>
              <div className="text-right flex-shrink-0">
                <StarRating rating={review.rating} />
                <p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>{format(new Date(review.submitted_at), 'MMM d, yyyy')}</p>
              </div>
            </div>
            {review.feedback && (
              <p className="mt-3 text-sm rounded-xl px-4 py-3 italic" style={{ background: 'var(--surface-subtle)', color: 'var(--ink-secondary)' }}>
                “{review.feedback}”
              </p>
            )}
            {review.rating >= 4 && (
              <p className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 size={13} /> Suggested for Google review
              </p>
            )}
          </button>
        ))}

        {!isLoading && filtered.length === 0 && (
          <div className="card empty-panel">
            <Star size={34} />
            <h2>{reviews.length ? 'No reviews match this rating filter' : 'No reviews yet'}</h2>
            <p>Customer reviews will appear here after service visits are completed.</p>
          </div>
        )}
      </div>

      {/* Review Detail Modal */}
      {selectedReview && (
        <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setSelectedReview(null) }}>
          <section className="modal-panel max-w-md" role="dialog" aria-modal="true" aria-label="Review details">
            <div className="modal-header">
              <div>
                <h2>{selectedReview.leads?.name || selectedReview.leads?.phone || 'Customer review'}</h2>
                <p>{selectedReview.bookings?.service_type || 'Service visit'} · {format(new Date(selectedReview.submitted_at), 'MMM d, yyyy')}</p>
              </div>
              <button type="button" className="icon-button" onClick={() => setSelectedReview(null)} aria-label="Close"><X size={18} /></button>
            </div>
            <div className="modal-body space-y-4">
              <div className="flex items-center justify-between">
                <StarRating rating={selectedReview.rating} size={20} />
                <span className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>{selectedReview.rating} / 5</span>
              </div>
              {selectedReview.feedback ? (
                <p className="text-sm rounded-xl p-4 italic leading-relaxed" style={{ background: 'var(--surface-subtle)', color: 'var(--ink-secondary)' }}>
                  “{selectedReview.feedback}”
                </p>
              ) : (
                <p className="text-sm" style={{ color: 'var(--muted)' }}>No written comment was left with this rating.</p>
              )}
              {selectedReview.leads?.phone && (
                <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--ink-secondary)' }}>
                  <Phone size={14} /> <a href={`tel:${selectedReview.leads.phone}`} className="hover:underline">{selectedReview.leads.phone}</a>
                </div>
              )}
              <div className="modal-actions">
                <button type="button" className="btn-secondary" onClick={() => setSelectedReview(null)}>Close</button>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
