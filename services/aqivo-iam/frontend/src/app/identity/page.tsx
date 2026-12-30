'use client'

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Card, Col, Input, Row, Select, Space, Table, Tag, Typography, message } from 'antd'
import { IamShell } from '@/components/IamShell'
import { iamApi } from '@/lib/iamApi'

export default function IdentityPage() {
  const qc = useQueryClient()
  const [orgName, setOrgName] = useState('')
  const [selectedOrg, setSelectedOrg] = useState<string>('')
  const [wsName, setWsName] = useState('')
  const [inviteEmail, setInviteEmail] = useState('')

  const orgsQ = useQuery({ queryKey: ['iam-orgs'], queryFn: () => iamApi.listOrganizations() })
  const activeOrgId = selectedOrg || orgsQ.data?.items?.[0]?.id || ''

  const wsQ = useQuery({
    queryKey: ['iam-ws', activeOrgId],
    queryFn: () => iamApi.listWorkspaces(activeOrgId),
    enabled: Boolean(activeOrgId),
  })
  const membersQ = useQuery({
    queryKey: ['iam-members', activeOrgId],
    queryFn: () => iamApi.listMembers(activeOrgId),
    enabled: Boolean(activeOrgId),
  })

  const createOrg = useMutation({
    mutationFn: () => iamApi.createOrganization({ name: orgName }),
    onSuccess: () => {
      message.success('Organization created')
      setOrgName('')
      void qc.invalidateQueries({ queryKey: ['iam-orgs'] })
    },
    onError: (e: Error) => message.error(e.message),
  })

  const createWs = useMutation({
    mutationFn: () => iamApi.createWorkspace(activeOrgId, { name: wsName }),
    onSuccess: () => {
      message.success('Workspace created')
      setWsName('')
      void qc.invalidateQueries({ queryKey: ['iam-ws', activeOrgId] })
    },
    onError: (e: Error) => message.error(e.message),
  })

  const invite = useMutation({
    mutationFn: () => iamApi.inviteMember(activeOrgId, { email: inviteEmail }),
    onSuccess: () => {
      message.success('Invitation sent')
      setInviteEmail('')
    },
    onError: (e: Error) => message.error(e.message),
  })

  return (
    <IamShell>
      <Space style={{ width: '100%', justifyContent: 'space-between', marginBottom: 16 }}>
        <Typography.Title level={4} style={{ margin: 0 }}>Organizations, Workspaces &amp; Members</Typography.Title>
        <Select
          style={{ width: 240 }}
          value={activeOrgId || undefined}
          placeholder="Select Organization"
          onChange={setSelectedOrg}
          options={(orgsQ.data?.items || []).map((o: any) => ({ value: o.id, label: o.name }))}
        />
      </Space>

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}>
          <Card title="Organizations" extra={
            <Space>
              <Input placeholder="New organization" value={orgName} onChange={(e) => setOrgName(e.target.value)} size="small" />
              <Button type="primary" size="small" onClick={() => createOrg.mutate()} disabled={!orgName}>Create</Button>
            </Space>
          }>
            <Table
              size="small"
              rowKey="id"
              dataSource={orgsQ.data?.items || []}
              columns={[
                { title: 'Name', dataIndex: 'name' },
                { title: 'Slug', dataIndex: 'slug' },
                { title: 'Status', dataIndex: 'status', render: (v: string) => <Tag color="blue">{v}</Tag> },
              ]}
            />
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card title="Workspaces" extra={
            <Space>
              <Input placeholder="New workspace" value={wsName} onChange={(e) => setWsName(e.target.value)} size="small" />
              <Button type="primary" size="small" onClick={() => createWs.mutate()} disabled={!wsName || !activeOrgId}>Add</Button>
            </Space>
          }>
            <Table
              size="small"
              rowKey="id"
              dataSource={wsQ.data?.items || []}
              columns={[
                { title: 'Name', dataIndex: 'name' },
                { title: 'Slug', dataIndex: 'slug' },
                { title: 'Active', dataIndex: 'is_active', render: (v: boolean) => <Tag color={v ? 'green' : 'default'}>{v ? 'YES' : 'NO'}</Tag> },
              ]}
            />
          </Card>
        </Col>
        <Col xs={24}>
          <Card title="Members & Invitations" extra={
            <Space>
              <Input placeholder="Invite email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} size="small" />
              <Button type="primary" size="small" onClick={() => invite.mutate()} disabled={!inviteEmail || !activeOrgId}>Invite</Button>
            </Space>
          }>
            <Table
              size="small"
              rowKey="user_id"
              dataSource={membersQ.data?.items || []}
              columns={[
                { title: 'Email', dataIndex: 'email' },
                { title: 'Name', dataIndex: 'full_name' },
                { title: 'Owner', dataIndex: 'is_owner', render: (v: boolean) => (v ? <Tag color="gold">OWNER</Tag> : 'Member') },
                { title: 'Status', dataIndex: 'status', render: (v: string) => <Tag color="green">{v}</Tag> },
              ]}
            />
          </Card>
        </Col>
      </Row>
    </IamShell>
  )
}
