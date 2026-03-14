import { createClient } from '@/utils/supabase/server'
import { redirect } from 'next/navigation'
import SummaryForm from '@/components/SummaryForm'
import SummaryListItem from '@/components/SummaryListItem'
import { LogOut, Youtube } from 'lucide-react'

export default async function DashboardPage() {
  const supabase = await createClient()

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()

  if (error || !user) {
    redirect('/login')
  }

  // Fetch recent summaries
  const { data: summaries } = await supabase
    .from('summaries')
    .select('*')
    .order('created_at', { ascending: false })

  return (
    <div className="min-h-screen bg-background text-foreground selection:bg-accent/30">
      {/* Navigation */}
      <nav className="glass sticky top-0 z-50">
        <div className="max-w-6xl mx-auto w-full px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3 group cursor-pointer">
            <div className="bg-gradient-to-br from-accent to-orange-500 text-accent-foreground rounded-xl w-10 h-10 flex items-center justify-center shadow-lg shadow-accent/20 group-hover:scale-105 transition-transform duration-300">
              <Youtube className="w-6 h-6" />
            </div>
            <div className="flex flex-col">
              <span className="font-display font-bold text-xl leading-none tracking-tight">AI Tube</span>
              <span className="text-[10px] uppercase tracking-[0.2em] text-accent font-semibold">Summarizer</span>
            </div>
          </div>
          <div className="flex items-center gap-6">
            <div className="hidden md:flex flex-col items-end">
              <span className="text-xs text-slate-500">Logged in as</span>
              <span className="text-sm font-medium text-slate-300">{user.email?.split('@')[0]}</span>
            </div>
            <form action="/auth/signout" method="post">
              <button className="flex items-center gap-2 text-sm text-slate-400 hover:text-white transition-all duration-200 py-2 px-4 rounded-full hover:bg-white/10 active:scale-95 border border-transparent hover:border-white/10">
                <LogOut className="w-4 h-4" />
                <span>Sign out</span>
              </button>
            </form>
          </div>
        </div>
      </nav>

      <div className="max-w-6xl mx-auto w-full p-6 pt-16 pb-24">
        {/* Hero Section */}
        <header className="mb-16 max-w-2xl">
          <h1 className="font-display text-5xl md:text-6xl font-extrabold tracking-tight mb-4">
            Video insights <span className="text-gradient">reimagined.</span>
          </h1>
          <p className="text-slate-400 text-xl leading-relaxed">
            Extract pure value from any YouTube video with our premium AI-driven summarization engine.
          </p>
        </header>
        
        <main className="grid grid-cols-1 lg:grid-cols-12 gap-12">
          {/* Main Action Area */}
          <div className="lg:col-span-8 space-y-12">
            <SummaryForm />
          </div>

          {/* Sidebar */}
          <div className="lg:col-span-4 space-y-8">
            <div className="flex items-center justify-between mb-2">
              <h2 className="font-display text-2xl font-bold">
                History
              </h2>
              <span className="glass px-3 py-1 rounded-full text-xs font-bold text-slate-400 border-white/5">
                {summaries?.length || 0}
              </span>
            </div>
            
            <div className="flex flex-col gap-4 max-h-[800px] overflow-y-auto pr-2 scrollbar-hide">
              {summaries && summaries.length > 0 ? (
                summaries.map((summary) => (
                  <SummaryListItem key={summary.id} summary={summary} />
                ))
              ) : (
                <div className="p-12 rounded-3xl bg-slate-900/50 border border-white/5 text-center flex flex-col items-center justify-center gap-4 group">
                  <div className="w-16 h-16 rounded-full bg-slate-800 flex items-center justify-center group-hover:bg-slate-700 transition-colors duration-500">
                    <span className="text-3xl opacity-50 grayscale group-hover:grayscale-0 transition-all">📝</span>
                  </div>
                  <div className="space-y-1">
                    <p className="font-medium text-slate-300">Your feed is empty</p>
                    <p className="text-xs text-slate-500">Paste a link to see the magic happen.</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </main>
      </div>
    </div>
  )
}

