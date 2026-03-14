'use client'

import { useState, useEffect } from 'react'
import { Trash2, ExternalLink, Clock, FileText } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/utils/supabase/client'

export default function SummaryListItem({ summary }: { summary: any }) {
  const router = useRouter()
  const [formattedDate, setFormattedDate] = useState<string>('')

  useEffect(() => {
    setFormattedDate(new Date(summary.created_at).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    }))
  }, [summary.created_at])

  const handleDelete = async (e: React.MouseEvent) => {
    e.stopPropagation()
    if (!confirm('Are you sure you want to delete this summary?')) return

    const supabase = createClient()
    const { error } = await supabase.from('summaries').delete().eq('id', summary.id)

    if (!error) {
      router.refresh()
    } else {
      console.error(error)
      alert("Failed to delete")
    }
  }

  return (
    <div className="group relative p-5 rounded-3xl bg-slate-900/40 border border-white/5 hover:border-accent/30 hover:bg-slate-900/60 transition-all duration-300 cursor-pointer">
      <div className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-4">
          <div className="bg-accent/10 p-2 rounded-xl text-accent">
            <FileText className="w-4 h-4" />
          </div>
          <button
            onClick={handleDelete}
            className="p-2 text-slate-600 hover:text-red-500 hover:bg-red-500/10 rounded-lg opacity-0 group-hover:opacity-100 transition-all duration-200"
            title="Delete summary"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>

        <div>
          <h3 className="font-display font-bold text-slate-100 leading-tight line-clamp-2 group-hover:text-white transition-colors">
            {summary.video_title}
          </h3>
          
          <div className="flex items-center gap-3 mt-3">
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              <Clock className="w-3 h-3" />
              {formattedDate}
            </div>
            <span className="w-1 h-1 rounded-full bg-slate-700" />
            <a
              href={summary.video_url}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="text-[10px] font-bold uppercase tracking-wider text-accent hover:text-orange-400 transition-colors flex items-center gap-1"
            >
              <ExternalLink className="w-3 h-3" />
              Video URL
            </a>
          </div>
        </div>

        <p className="text-sm text-slate-400 line-clamp-2 leading-relaxed italic">
          "{summary.summary}"
        </p>
      </div>
    </div>
  )
}

