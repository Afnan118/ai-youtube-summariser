import { createClient } from '@/utils/supabase/server'
import { redirect } from 'next/navigation'
import LoginButton from '@/components/LoginButton'

export default async function LoginPage() {
  const supabase = await createClient()

  // Always check if the user is already logged in
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (user) {
    redirect('/dashboard')
  }

  return (
    <div className="flex flex-col items-center justify-center min-h-screen p-8 bg-black text-white">
      <div className="w-full max-w-md p-8 bg-zinc-950 rounded-2xl border border-zinc-900 shadow-xl flex flex-col items-center text-center">
        <h1 className="text-3xl font-bold mb-2">Welcome Back</h1>
        <p className="text-gray-400 mb-8">Sign in to start summarizing videos</p>
        
        <LoginButton />
        
        <p className="mt-8 text-sm text-gray-500">
          By continuing, you agree to our Terms of Service and Privacy Policy.
        </p>
      </div>
    </div>
  )
}
