import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery, useMutation } from '@tanstack/react-query'
import { Star, Loader2, CheckCircle } from 'lucide-react'
import api from '../lib/api'
import toast from 'react-hot-toast'

function StarPicker({ value, onChange }) {
  const [hovered, setHovered] = useState(0)
  return (
    <div className="flex gap-2">
      {[1,2,3,4,5].map(n => (
        <button key={n} type="button"
          onMouseEnter={() => setHovered(n)}
          onMouseLeave={() => setHovered(0)}
          onClick={() => onChange(n)}
          className="transition-transform hover:scale-110">
          <Star size={36} className={
            n <= (hovered || value)
              ? 'text-amber-400 fill-amber-400'
              : 'text-gray-200'
          } />
        </button>
      ))}
    </div>
  )
}

export default function ReviewFormPage() {
  const { token } = useParams()
  const [rating, setRating] = useState(0)
  const [feedback, setFeedback] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [result, setResult] = useState(null)

  const { data, isLoading, error } = useQuery({
    queryKey: ['review', token],
    queryFn: () => api.get(`/reviews/${token}`).then(r => r.data),
  })

  const submit = useMutation({
    mutationFn: () => api.post(`/reviews/${token}`, { rating, feedback }),
    onSuccess: (res) => {
      setResult(res.data)
      setSubmitted(true)
    },
    onError: () => toast.error('Failed to submit review. Please try again.'),
  })

  if (isLoading) return (
    <div className="min-h-screen flex items-center justify-center">
      <Loader2 size={32} className="animate-spin text-brand-500" />
    </div>
  )

  if (error || !data) return (
    <div className="min-h-screen flex items-center justify-center">
      <p className="text-gray-500">Review link not found or expired.</p>
    </div>
  )

  if (data.alreadySubmitted || submitted) return (
    <div className="min-h-screen bg-gradient-to-br from-brand-50 to-white flex items-center justify-center p-4">
      <div className="text-center max-w-md">
        <CheckCircle size={64} className="text-emerald-500 mx-auto mb-4" />
        <h1 className="text-2xl font-bold text-gray-900 mb-2">Thank you! 🎉</h1>
        <p className="text-gray-600">{result?.message || 'Your review has been submitted.'}</p>
        {result?.suggestGoogle && (
          <div className="mt-6 p-4 bg-brand-50 rounded-2xl">
            <p className="text-sm font-medium text-gray-700 mb-3">Love our service? Help others find us!</p>
            <a href={`https://www.google.com/search?q=${encodeURIComponent(result.businessName || 'our business')}+reviews`}
              target="_blank" rel="noopener noreferrer"
              className="btn-primary inline-flex items-center gap-2">
              ⭐ Leave a Google Review
            </a>
          </div>
        )}
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-gradient-to-br from-brand-50 to-white flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl shadow-xl p-8 max-w-md w-full">
        <div className="text-center mb-6">
          <div className="text-4xl mb-3">⭐</div>
          <h1 className="text-2xl font-bold text-gray-900">{data.businessName}</h1>
          <p className="text-gray-500 mt-1">How was your {data.serviceType} experience?</p>
        </div>

        <div className="flex justify-center mb-6">
          <StarPicker value={rating} onChange={setRating} />
        </div>

        <div className="mb-6">
          <label className="block text-sm font-medium text-gray-700 mb-2">Tell us more (optional)</label>
          <textarea
            value={feedback}
            onChange={e => setFeedback(e.target.value)}
            className="input min-h-[100px] resize-none"
            placeholder="What did you think of the service? Any suggestions?"
          />
        </div>

        <button
          onClick={() => submit.mutate()}
          disabled={!rating || submit.isPending}
          className="btn-primary w-full py-3 text-base">
          {submit.isPending ? 'Submitting…' : 'Submit Review'}
        </button>
      </div>
    </div>
  )
}
