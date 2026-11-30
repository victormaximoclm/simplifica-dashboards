// Third-party Imports
import { redirect } from 'next/navigation'

// /dashboards virou só um atalho para a página de entrada, que escolhe o módulo com conteúdo disponível
const DashboardHome = async ({ params }) => {
  const { lang } = await params

  redirect(`/${lang}/home`)
}

export default DashboardHome
