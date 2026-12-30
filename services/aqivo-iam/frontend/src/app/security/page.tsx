'use client'

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Card, Col, Input, Row, Space, Table, Tag, Typography, message } from 'antd'
import { IamShell } from '@/components/IamShell'
import { iamApi } from '@/lib/iamApi'

export default function SecurityPage() {
  const qc = useQueryClient()
  const [keyName, setKeyName] = useState('')
  const [clientName, setClientName] = useState('')
  const [revealed, setRevealed] = useState('')

  const orgsQ = useQuery({ queryKey: ['iam-orgs'], queryFn: () => iamApi.listOrganizations() })
  const orgId = orgsQ.data?.items?.[0]?.id || ''

  const prodsQ = useQuery({ queryKey: ['iam-products'], queryFn: () => iamApi.listProducts() })
  const mfaQ = useQuery({ queryKey: ['iam-mfa'], queryFn: () => iamApi.listMfa() })
  const keysQ = useQuery({ queryKey: ['iam-keys', orgId], queryFn: () => iamApi.listApiKeys(orgId), enabled: Boolean(orgId) })
  const oauthQ = useQuery({ queryKey: ['iam-oauth', orgId], queryFn: () => iamApi.listOAuthClients(orgId), enabled: Boolean(orgId) })
  const auditQ = useQuery({ queryKey: ['iam-audit', orgId], queryFn: () => iamApi.listAuditLogs(orgId), enabled: Boolean(orgId) })

  const enrollMfa = useMutation({
    mutationFn: () => iamApi.enrollMfa({ method_type: 'TOTP', label: 'Authenticator App' }),
    onSuccess: (res) => {
      setRevealed(`TOTP Secret: ${res.provisioning_secret} | Recovery Codes: ${(res.recovery_codes || []).join(', ')}`)
      message.success('MFA enrolled')
      void qc.invalidateQueries({ queryKey: ['iam-mfa'] })
    },
    onError: (e: Error) => message.error(e.message),
  })

  const addKey = useMutation({
    mutationFn: () => iamApi.createApiKey({ organization_id: orgId, name: keyName, scopes: ['analytics.view'] }),
    onSuccess: (res) => {
      setRevealed(`API Key (copy once): ${res.plaintext_key}`)
      setKeyName('')
      message.success('API key created')
      void qc.invalidateQueries({ queryKey: ['iam-keys', orgId] })
    },
    onError: (e: Error) => message.error(e.message),
  })

  const addOAuth = useMutation({
    mutationFn: () => iamApi.createOAuthClient({ organization_id: orgId, name: clientName, redirect_uris: ['https://app.aqivo.shop/callback'] }),
    onSuccess: (res) => {
      setRevealed(`OAuth Client ID: ${res.client_id} | Secret: ${res.client_secret}`)
      setClientName('')
      message.success('OAuth client registered')
      void qc.invalidateQueries({ queryKey: ['iam-oauth', orgId] })
    },
    onError: (e: Error) => message.error(e.message),
  })

  return (
    <IamShell>
      <Typography.Title level={4}>MFA, OAuth Clients, API Keys &amp; Audit Logs</Typography.Title>
      {revealed && (
        <Card size="small" style={{ marginBottom: 16, borderColor: '#52c41a', background: '#f6ffed' }}>
          <Typography.Text code>{revealed}</Typography.Text>
        </Card>
      )}
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}>
          <Card title="Multi-Factor Authentication (MFA)" extra={<Button type="primary" size="small" onClick={() => enrollMfa.mutate()}>Enroll TOTP</Button>}>
            <Table
              size="small"
              rowKey="id"
              dataSource={mfaQ.data?.items || []}
              columns={[
                { title: 'Method', dataIndex: 'method_type' },
                { title: 'Label', dataIndex: 'label' },
                { title: 'Verified', dataIndex: 'is_verified', render: (v: boolean) => <Tag color={v ? 'green' : 'orange'}>{v ? 'VERIFIED' : 'PENDING'}</Tag> },
              ]}
            />
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card title="Supported Aqivo Products">
            <Table
              size="small"
              rowKey="id"
              dataSource={prodsQ.data?.items || []}
              columns={[
                { title: 'Product', dataIndex: 'name' },
                { title: 'Namespace', dataIndex: 'code', render: (v: string) => <Tag color="cyan">{v}</Tag> },
              ]}
            />
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card title="API Keys" extra={
            <Space>
              <Input size="small" placeholder="Key name" value={keyName} onChange={(e) => setKeyName(e.target.value)} />
              <Button type="primary" size="small" onClick={() => addKey.mutate()} disabled={!keyName || !orgId}>Create</Button>
            </Space>
          }>
            <Table
              size="small"
              rowKey="id"
              dataSource={keysQ.data?.items || []}
              columns={[
                { title: 'Name', dataIndex: 'name' },
                { title: 'Prefix', dataIndex: 'key_prefix' },
                { title: 'Status', dataIndex: 'is_active', render: (v: boolean) => <Tag color={v ? 'blue' : 'red'}>{v ? 'ACTIVE' : 'REVOKED'}</Tag> },
              ]}
            />
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card title="OAuth2 / SSO Clients" extra={
            <Space>
              <Input size="small" placeholder="Client name" value={clientName} onChange={(e) => setClientName(e.target.value)} />
              <Button type="primary" size="small" onClick={() => addOAuth.mutate()} disabled={!clientName || !orgId}>Register</Button>
            </Space>
          }>
            <Table
              size="small"
              rowKey="id"
              dataSource={oauthQ.data?.items || []}
              columns={[
                { title: 'Name', dataIndex: 'name' },
                { title: 'Client ID', dataIndex: 'client_id' },
              ]}
            />
          </Card>
        </Col>
        <Col xs={24}>
          <Card title="Immutable Audit Logs">
            <Table
              size="small"
              rowKey="id"
              dataSource={auditQ.data?.items || []}
              columns={[
                { title: 'Action', dataIndex: 'action', render: (v: string) => <Tag color="blue">{v}</Tag> },
                { title: 'Resource', render: (_: any, r: any) => `${r.resource_type} ${r.resource_id}` },
                { title: 'Request ID', dataIndex: 'request_id' },
                { title: 'Timestamp', dataIndex: 'created_at', render: (v: string) => (v ? new Date(v).toLocaleString() : '—') },
              ]}
            />
          </Card>
        </Col>
      </Row>
    </IamShell>
  )
}
