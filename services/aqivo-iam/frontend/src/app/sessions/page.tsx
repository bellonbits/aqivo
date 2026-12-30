'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Card, Space, Table, Tag, Typography, message } from 'antd'
import { IamShell } from '@/components/IamShell'
import { iamApi } from '@/lib/iamApi'

export default function SessionsPage() {
  const qc = useQueryClient()
  const sessionsQ = useQuery({ queryKey: ['iam-sessions'], queryFn: () => iamApi.listSessions() })

  const revokeMut = useMutation({
    mutationFn: (id: string) => iamApi.revokeSession(id),
    onSuccess: () => {
      message.success('Session revoked')
      void qc.invalidateQueries({ queryKey: ['iam-sessions'] })
    },
    onError: (e: Error) => message.error(e.message),
  })

  const revokeOthersMut = useMutation({
    mutationFn: () => iamApi.revokeOthers(),
    onSuccess: (res) => {
      message.success(`Revoked ${res.revoked_count} other session(s)`)
      void qc.invalidateQueries({ queryKey: ['iam-sessions'] })
    },
    onError: (e: Error) => message.error(e.message),
  })

  return (
    <IamShell>
      <Space style={{ width: '100%', justifyContent: 'space-between', marginBottom: 16 }}>
        <Typography.Title level={4} style={{ margin: 0 }}>Active Sessions &amp; Devices</Typography.Title>
        <Button danger onClick={() => revokeOthersMut.mutate()} loading={revokeOthersMut.isPending}>
          Sign Out All Other Devices
        </Button>
      </Space>

      <Card>
        <Table
          size="small"
          rowKey="id"
          loading={sessionsQ.isLoading}
          dataSource={sessionsQ.data?.items || []}
          columns={[
            {
              title: 'Device & Browser',
              render: (_: any, s: any) => (
                <Space>
                  <span>{s.browser} on {s.os} ({s.device_type})</span>
                  {s.is_current && <Tag color="green">Current Device</Tag>}
                  {s.is_suspicious && <Tag color="orange">Suspicious</Tag>}
                </Space>
              ),
            },
            { title: 'IP / Location', render: (_: any, s: any) => `${s.ip_address} · ${s.location}` },
            {
              title: 'Status',
              dataIndex: 'status',
              render: (v: string) => <Tag color={v === 'ACTIVE' ? 'blue' : 'red'}>{v}</Tag>,
            },
            { title: 'Last Activity', dataIndex: 'last_activity_at', render: (v: string) => (v ? new Date(v).toLocaleString() : '—') },
            { title: 'Expires', dataIndex: 'expires_at', render: (v: string) => (v ? new Date(v).toLocaleString() : '—') },
            {
              title: 'Action',
              render: (_: any, s: any) =>
                s.status === 'ACTIVE' ? (
                  <Button size="small" danger onClick={() => revokeMut.mutate(s.id)}>
                    Revoke
                  </Button>
                ) : null,
            },
          ]}
        />
      </Card>
    </IamShell>
  )
}
