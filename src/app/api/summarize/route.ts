import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { YoutubeTranscript } from 'youtube-transcript'
import Groq from 'groq-sdk'

// Initialize Groq client
const groq = new Groq({ apiKey: process.env.GROQ_API_KEY })

function extractVideoId(url: string) {
  const regExp = /^.*((youtu.be\/)|(v\/)|(\/u\/\w\/)|(embed\/)|(watch\?))\??v?=?([^#&?]*).*/
  const match = url.match(regExp)
  return match && match[7].length === 11 ? match[7] : false
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient()

    // 1. Authenticate User
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized. Please log in.' }, { status: 401 })
    }

    // 2. Parse Request Body
    const body = await req.json()
    const { videoUrl, language = 'English' } = body

    if (!videoUrl) {
      return NextResponse.json({ error: 'Missing video URL.' }, { status: 400 })
    }

    // 3. Extract Video ID
    const videoId = extractVideoId(videoUrl)
    if (!videoId) {
      return NextResponse.json({ error: 'Invalid YouTube URL.' }, { status: 400 })
    }

    // 4. Fetch Transcript
    let transcriptItems;
    try {
      // Use videoId instead of videoUrl for higher reliability
      // and add a small retry mechanism
      let lastError: any;
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          console.log(`[Summarize] Fetching transcript for ${videoId} (Attempt ${attempt})...`)
          transcriptItems = await YoutubeTranscript.fetchTranscript(videoId)
          if (transcriptItems && transcriptItems.length > 0) break;
        } catch (e: any) {
          lastError = e;
          console.warn(`[Summarize] Attempt ${attempt} failed:`, e.message)
          if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 500))
        }
      }
      
      if (!transcriptItems || transcriptItems.length === 0) {
        throw lastError || new Error('Transcript is empty')
      }
    } catch (error: any) {
      console.error('Transcript error:', error);
      // Give more context if it's a known error type
      const isCaptionsDisabled = error.message?.toLowerCase().includes('transcript is disabled') || 
                               error.message?.toLowerCase().includes('could not find transcript')
      
      return NextResponse.json({ 
        error: isCaptionsDisabled 
          ? 'Could not fetch transcript. Make sure the video has captions enabled.' 
          : `Transcript error: ${error.message || 'The video service is currently unavailable. Please try again later.'}`
      }, { status: 400 })
    }

    if (!transcriptItems || transcriptItems.length === 0) {
      return NextResponse.json({ error: 'No transcript found for this video.' }, { status: 400 })
    }

    // Build a condensed but complete transcript for the AI:
    // 1. Sample ~25 timestamp entries evenly from the full video (for good timestamp coverage)
    // 2. Plain text capped at 3000 chars (for summary quality)
    const step = Math.max(1, Math.floor(transcriptItems.length / 12))
    const sampledTimestamps = transcriptItems
      .filter((_, idx) => idx % step === 0)
      .map(item => {
        const minutes = Math.floor(item.offset / 1000 / 60)
        const seconds = Math.floor((item.offset / 1000) % 60)
        return `[${minutes}:${seconds.toString().padStart(2, '0')}] ${item.text}`
      })
      .join('\n')

    const plainText = transcriptItems.map(i => i.text).join(' ').substring(0, 2500)
    const words = transcriptItems.reduce((acc, i) => acc + i.text.split(' ').length, 0)

    const condensedTranscript = `TIMESTAMPS:\n${sampledTimestamps}\n\nTEXT:\n${plainText}`

    // 5. Send to Groq AI
    const systemPrompt = `You are an expert AI summarizer and translator. You ALWAYS output valid JSON.
IMPORTANT JSON KEY RULE: The JSON keys (title, summary, key_points, actionable_insights, timestamped_sections, time, description) must ALWAYS remain in English exactly as specified. NEVER translate the JSON keys. Only translate the string VALUES inside the JSON.`

    const isKorean = language === 'Korean'
    const isHindi = language === 'Hindi'
    const isHighToken = isKorean || isHindi

    // Korean gets strictest limits: Hangul is most token-heavy
    const koreanLimits = '\n5. ULTRA SHORT: summary = 1 sentence ONLY. key_points = exactly 2 items. actionable_insights = exactly 1 item. timestamped_sections = exactly 2 items. Keep EVERY item under 10 words.'
    const hindiLimits = '\n5. STRICT LIMITS: summary = max 2 sentences. key_points = exactly 3 short items. actionable_insights = exactly 2 items. timestamped_sections = exactly 3 items.'
    const defaultLimits = '\n5. Summary should be 1-2 short paragraphs. key_points = 4-5 items. actionable_insights = 3 items. timestamped_sections = 5-6 items.'
    const lengthRule = isKorean ? koreanLimits : isHindi ? hindiLimits : defaultLimits

    const userPrompt = `Summarize and translate the following YouTube video transcript into ${language}.

RULES:
1. Translate ALL text values into ${language}. Do NOT use English in any value unless the requested language is English.${isHindi ? ' Write in DEVANAGARI SCRIPT (हिन्दी), NOT in romanized/transliterated form.' : isKorean ? ' Write in HANGUL SCRIPT (한국어), NOT romanized form.' : ''}
2. The JSON keys must stay in English exactly as shown below. Do NOT translate any key name.
3. Use timestamps from the TIMESTAMP INDEX for timestamped_sections.
4. Be very concise to keep the JSON short.${lengthRule}
6. Output ONLY the JSON object, no other text.

Required JSON format:
{
  "title": "<video title in ${language}>",
  "summary": "<summary in ${language}>",
  "key_points": ["<point in ${language}>"],
  "actionable_insights": ["<insight in ${language}>"],
  "timestamped_sections": [{ "time": "M:SS", "description": "<topic in ${language}>" }]
}

Transcript:
${condensedTranscript.substring(0, isKorean ? 800 : isHindi ? 2000 : 4000)}`

    // Korean needs the most headroom: tiny input, large output budget
    const maxTokens = isKorean ? 2500 : isHindi ? 2000 : 1200



    const chatCompletion = await groq.chat.completions.create({
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ],
      model: 'llama-3.1-8b-instant',
      response_format: { type: 'json_object' },
      temperature: 0.3,
      max_tokens: maxTokens,
    })

    const responseContent = chatCompletion.choices[0]?.message?.content
    if (!responseContent) {
      throw new Error('No content returned from Groq')
    }

    const aiData = JSON.parse(responseContent)
    // Debug: log all keys the AI actually returned (visible in Next.js server terminal)
    console.log('[Groq response keys]', Object.keys(aiData))
    console.log('[Groq raw title]', aiData.title)

    // Helper: resolve a field by trying multiple possible key names
    const resolveField = (obj: any, ...keys: string[]) => {
      for (const k of keys) {
        if (obj[k] !== undefined && obj[k] !== null && obj[k] !== '') return obj[k]
      }
      // Last resort: return the first string-valued key that isn't a known skip key
      const skipKeys = ['time', 'description']
      for (const k of Object.keys(obj)) {
        if (!skipKeys.includes(k) && typeof obj[k] === 'string') return obj[k]
      }
      return undefined
    }

    // Resolve all fields with English + possible translated keys
    const resolvedTitle    = resolveField(aiData, 'title', '제목', 'タイトル', 'titre', 'titulo')
    const resolvedSummary  = resolveField(aiData, 'summary', '요약', '要約', 'résumé', 'resumen', 'zusammenfassung', 'सारांश')
    const resolvedPoints   = aiData.key_points   ?? aiData['주요 포인트'] ?? aiData['key points'] ?? aiData['포인트'] ?? aiData['重要ポイント'] ?? []
    const resolvedInsights = aiData.actionable_insights ?? aiData['실행 가능한 인사이트'] ?? aiData['인사이트'] ?? aiData['insights'] ?? []
    const resolvedTimestamps = aiData.timestamped_sections ?? aiData['타임스탬프 섹션'] ?? aiData['sections'] ?? []

    // 6. Save to Supabase
    let finalSummary;

    // First attempt to insert into summaries
    const { data: newSummary, error: dbError } = await supabase
      .from('summaries')
      .insert({
        user_id: user.id,
        video_url: videoUrl,
        video_title: resolvedTitle || 'Unknown Title',
        summary: resolvedSummary,
        key_points: {
          points: resolvedPoints,
          insights: resolvedInsights,
          timestamps: resolvedTimestamps,
          wordCount: words
        }
      })

      .select()
      .single()

    if (dbError) {
      if (dbError.code === '23503') { 
        // Foreign key violation for users table
        // Attempt to heal the user table by manually inserting the user record
        const { error: userInsertError } = await supabase
          .from('users')
          .insert({
             id: user.id,
             email: user.email,
             name: user.user_metadata?.full_name || 'Unknown User'
          })

        if (!userInsertError) {
          // Retry the summary insertion
          const { data: retrySummary, error: retryError } = await supabase
            .from('summaries')
            .insert({
              user_id: user.id,
              video_url: videoUrl,
              video_title: aiData.title || 'Unknown Title',
              summary: aiData.summary,
              key_points: {
                points: aiData.key_points,
                insights: aiData.actionable_insights,
                timestamps: aiData.timestamped_sections,
                wordCount: words
              }
            })
            .select()
            .single()

          if (retryError) {
             console.error("Database Error on Retry:", retryError)
             return NextResponse.json({ error: `Database Error: ${retryError.message}` }, { status: 500 })
          } else {
             finalSummary = retrySummary
          }
        } else {
          console.error("Failed to auto-create user record:", userInsertError)
          return NextResponse.json({ error: `Database Error: ${dbError.message}` }, { status: 500 })
        }
      } else {
         console.error("Database Error:", dbError)
         return NextResponse.json({ error: `Database Error: ${dbError.message}` }, { status: 500 })
      }
    } else {
      finalSummary = newSummary;
    }

    // 7. Return Result
    return NextResponse.json({ success: true, data: finalSummary })

  } catch (error: any) {
    console.error('Summarize API Error:', error)
    return NextResponse.json({ error: error.message || 'An unexpected error occurred during summarization.' }, { status: 500 })
  }
}
