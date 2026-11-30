// Third-party Imports
import { redirect } from 'next/navigation'

import { getServerSession } from 'next-auth'

import { authOptions } from '@/libs/auth'
import { resolveHomePath } from '@/libs/homeRoute'

// Página de entrada: abre o primeiro módulo com conteúdo disponível (dashboard → formulários → documentos)
const HomePage = async ({ params }) => {
  const { lang } = await params
  const session = await getServerSession(authOptions)

  if (!session) {
    redirect(`/${lang}/login`)
  }

  const homePath = await resolveHomePath(session)

  if (homePath) {
    redirect(`/${lang}${homePath}`)
  }

  return (
    <div className='flex flex-col items-center justify-center min-h-[60vh] gap-4'>
      <i className='tabler-layout-off text-6xl text-gray-400 dark:text-gray-600' />
      <h4 className='text-xl font-medium text-gray-800 dark:text-gray-200'>Nenhum conteúdo disponível</h4>
      <p className='text-gray-600 dark:text-gray-400 text-center max-w-md'>
        Ainda não há dashboards, formulários ou documentos liberados para você neste espaço de trabalho. Entre em
        contato com o administrador para solicitar acesso.
      </p>
    </div>
  )
}

export default HomePage
