'use client'

import { useQuery } from '@tanstack/react-query'
import { Card, Col, Row, Statistic, Table, Tag, Typography } from 'antd'
import { IamShell } from '@/components/IamShell'
import { iamApi } from '@/lib/iamApi'

export default function OverviewPage() {
  const sessionsQ = useQuery({ queryKey: ['iam-sessions'], queryFn: () => iamApi.listSessions() })
  const orgsQ = useQuery({ queryKey: ['iam-orgs'], queryFn: () => iamApi.listOrganizations() })
  const histQ = useQuery({ queryKey: ['iam-hist'], queryFn: () => iamApi.listHistory() })
  const permsQ = useQuery({ queryKey: ['iam-perms'], queryFn: () => iamApi.listPermissions() })

  const activeSessions = (sessionsQ.data?.items || []).filter((s: any) => s.status === 'ACTIVE').length

  return (
    <IamShell>
      <Typography.Title level={4}>Security Overview</Typography.Title>
      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        <Col xs={12} md={6}>
          <Card><Statistic title="Active Sessions" value={activeSessions} /></Card>
        </Col>
        <Col xs={12} md={6}>
          <Card><Statistic title="Organizations" value={orgsQ.data?.items?.length ?? 0} /></Card>
        </Col>
        <Col xs={12} md={6}>
          <Card><Statistic title="Granular Permissions" value={permsQ.data?.items?.length ?? 0} /></Card>
        </Col>
        <Col xs={12} md={6}>
          <Card><Statistic title="Auth Events" value={histQ.data?.items?.length ?? 0} /></Card>
        </Col>
      </Row>

      <Card title="Recent Authentication Activity">
        <Table
          size="small"
          rowKey="id"
          loading={histQ.isLoading}
          dataSource={histQ.data?.items || []}
          columns={[
            { title: 'Event', dataIndex: 'event_type', render: (v: string) => <Tag color="blue">{v}</Tag> },
            { title: 'IP Address', dataIndex: 'ip_address' },
            { title: 'Timestamp', dataIndex: 'created_at', render: (v: string) => (v ? new Date(v).toLocaleString() : '—') },
          ]}
        />
      </Card>
    </IamShell>
  )
}
