import { useQuery } from '@tanstack/react-query'
import { Star } from 'lucide-react'
import { format } from 'date-fns'
import api from '../lib/api'

function StarRating({ rating }) {
  return (
    <div className="flex gap-0.5">
      {[1,2,3,4,5].map(n => (
        <Star key={n} size={14} className={n <= rating ? 'text-amber-400 fill-amber-400' : 'text-gray-200'} />
      ))}
    </div>
  )
}

export default function ReviewsPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['reviews'],
    queryFn: () => api.get('/reviews').then(r => r.data),
  })

  const reviews = data?.reviews || []
  const avg = reviews.length ? (reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1) : null

  return (
    <div className="p-8 max-w-4xl mx-auto">
      <div className="flex items-start justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Reviews</h1>
          <p className="text-sm text-gray-400 mt-0.5">{reviews.length} reviews collected</p>
        </div>
        {avg && (
          <div className="card text-center px-6 py-3">
            <p className="text-3xl font-bold text-gray-900">{avg}</p>
            <StarRating rating={Math.round(avg)} />
            <p className="text-xs text-gray-400 mt-1">Average rating</p>
          </div>
        )}
      </div>

      <div className="space-y-4">
        {isLoading && [...Array(3)].map((_, i) => (
          <div key={i} className="card animate-pulse h-24" />
        ))}

        {!isLoading && reviews.map(review => (
          <div key={review.id} className="card">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-amber-50 text-amber-600 font-bold flex items-center justify-center">
                  {review.leads?.name?.[0]?.toUpperCase() || '?'}
                </div>
                <div>
                  <p className="font-medium text-gray-900">{review.leads?.name || review.leads?.phone}</p>
                  <p className="text-xs text-gray-400">{review.bookings?.service_type}</p>
                </div>
              </div>
              <div className="text-right">
                <StarRating rating={review.rating} />
                <p className="text-xs text-gray-400 mt-1">{format(new Date(review.submitted_at), 'MMM d, yyyy')}</p>
              </div>
            </div>
            {review.feedback && (
              <p className="mt-3 text-sm text-gray-600 bg-gray-50 rounded-xl px-4 py-3 italic">"{review.feedback}"</p>
            )}
            {review.rating >= 4 && (
              <p className="mt-2 text-xs text-emerald-600">✓ Customer suggested for Google review</p>
            )}
          </div>
        ))}

        {!isLoading && reviews.length === 0 && (
          <div className="card text-center py-16 text-gray-400">
            <Star size={40} className="mx-auto mb-3 opacity-30" />
            <p>No reviews yet — they'll appear here after jobs are completed</p>
          </div>
        )}
      </div>
    </div>
  )
}
