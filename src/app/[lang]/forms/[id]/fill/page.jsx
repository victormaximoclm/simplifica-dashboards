import { redirect } from 'next/navigation'

import { getServerSession } from 'next-auth'

import { authOptions } from '@/libs/auth'
import { createDedupedAuditLog } from '@/libs/auditService'
import { isHighAdmin } from '@/utils/roleHelpers'
import { prisma } from '@/libs/prisma'
import { canNonHighAdminAccessForm, getUserFormContext } from '@/libs/formAccess'
import FormFillView from '@/views/forms/FormFillView'
import { toClientForm } from '@/libs/formSanitize'
import { canGeneratePublicLinksInFill } from '@/libs/formPermissions'

const FormFillPage = async ({ params }) => {
  const { lang, id } = await params
  const session = await getServerSession(authOptions)

  if (!session) redirect(`/${lang}/login`)

  const role = session.user.role

  const form = await prisma.form.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      description: true,
      fields: true,
      workspaceId: true,
      allowedCargos: true,
      allowedRoles: true,
      allowPublicLink: true,
      pagination: true,
      refreshOnSubmit: true
    }
  })

  if (!form) redirect(`/${lang}/forms`)

  if (!isHighAdmin(role)) {
    if (form.workspaceId !== session.user.workspaceId) redirect(`/${lang}/forms`)
  }

  let ctx = {}

  if (!isHighAdmin(role)) {
    if (role !== 'admin') ctx = await getUserFormContext(session.user.id)
    if (!canNonHighAdminAccessForm(role, form, ctx)) redirect(`/${lang}/forms`)
  }

  const canManage = await canGeneratePublicLinksInFill(role, form, ctx)

  // Abertura do formulário (Relatório de Uso: aberturas x envios). Uma por usuário e formulário a cada 15 min.
  await createDedupedAuditLog({
    userId: session.user.id,
    tenantId: form.workspaceId,
    action: 'FORM_VIEW',
    resource: 'form',
    resourceId: form.id,
    metadata: { name: form.title, source: 'form-fill-page' },
    dedupeWindowMinutes: 15
  }).catch(() => {})

  return <FormFillView form={toClientForm(form)} canManage={canManage} lang={lang} />
}

export default FormFillPage
