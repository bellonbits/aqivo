'use client'

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Card, Col, Input, Row, Select, Space, Table, Tag, Typography, message } from 'antd'
import { IamShell } from '@/components/IamShell'
import { iamApi } from '@/lib/iamApi'

export default function AccessPage() {
  const qc = useQueryClient()
  const [roleName, setRoleName] = useState('')
  const [selectedPerms, setSelectedPerms] = useState<string[]>(['analytics.view'])
  const [polName, setPolName] = useState('')

  const orgsQ = useQuery({ queryKey: ['iam-orgs'], queryFn: () => iamApi.listOrganizations() })
  const orgId = orgsQ.data?.items?.[0]?.id || ''

  const permsQ = useQuery({ queryKey: ['iam-perms'], queryFn: () => iamApi.listPermissions() })
  const rolesQ = useQuery({ queryKey: ['iam-roles', orgId], queryFn: () => iamApi.listRoles(orgId || undefined) })
  const policiesQ = useQuery({
    queryKey: ['iam-policies', orgId],
    queryFn: () => iamApi.listPolicies(orgId),
    enabled: Boolean(orgId),
  })

  const createRole = useMutation({
    mutationFn: () => iamApi.createRole({ organization_id: orgId, name: roleName, scope: 'ORGANIZATION', permissions: selectedPerms }),
    onSuccess: () => {
      message.success('Custom role created')
      setRoleName('')
      void qc.invalidateQueries({ queryKey: ['iam-roles', orgId] })
    },
    onError: (e: Error) => message.error(e.message),
  })

  const createPol = useMutation({
    mutationFn: () =>
      iamApi.createPolicy({
        organization_id: orgId,
        name: polName,
        effect: 'DENY',
        action_pattern: 'billing.manage',
        conditions: { require_mfa: true },
      }),
    onSuccess: () => {
      message.success('Access policy created')
      setPolName('')
      void qc.invalidateQueries({ queryKey: ['iam-policies', orgId] })
    },
    onError: (e: Error) => message.error(e.message),
  })

  return (
    <IamShell>
      <Typography.Title level={4}>Roles, Permissions &amp; Access Policies</Typography.Title>
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={14}>
          <Card title="Roles & Effective Permissions" extra={
            <Space>
              <Input placeholder="Custom role name" value={roleName} onChange={(e) => setRoleName(e.target.value)} size="small" />
              <Select
                mode="multiple"
                size="small"
                style={{ width: 200 }}
                value={selectedPerms}
                onChange={setSelectedPerms}
                options={(permsQ.data?.items || []).map((p: any) => ({ value: p.key, label: p.key }))}
              />
              <Button type="primary" size="small" onClick={() => createRole.mutate()} disabled={!roleName || !orgId}>Create Role</Button>
            </Space>
          }>
            <Table
              size="small"
              rowKey="id"
              dataSource={rolesQ.data?.items || []}
              columns={[
                { title: 'Name', dataIndex: 'name' },
                { title: 'Scope', dataIndex: 'scope', render: (v: string) => <Tag>{v}</Tag> },
                { title: 'Permissions', dataIndex: 'permissions', render: (ps: string[]) => `${ps?.length ?? 0} permissions` },
              ]}
            />
          </Card>
        </Col>
        <Col xs={24} lg={10}>
          <Card title="ABAC Access Policies" extra={
            <Space>
              <Input placeholder="Policy name" value={polName} onChange={(e) => setPolName(e.target.value)} size="small" />
              <Button type="primary" size="small" onClick={() => createPol.mutate()} disabled={!polName || !orgId}>Add MFA Rule</Button>
            </Space>
          }>
            <Table
              size="small"
              rowKey="id"
              dataSource={policiesQ.data?.items || []}
              columns={[
                { title: 'Name', dataIndex: 'name' },
                { title: 'Effect', dataIndex: 'effect', render: (v: string) => <Tag color="red">{v}</Tag> },
                { title: 'Action', dataIndex: 'action_pattern' },
              ]}
            />
          </Card>
        </Col>
      </Row>
    </IamShell>
  )
}
