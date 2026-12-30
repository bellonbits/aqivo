'use client'

import { useEffect, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  ApartmentOutlined,
  AuditOutlined,
  DashboardOutlined,
  KeyOutlined,
  LaptopOutlined,
  LogoutOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons'
import { Button, Layout, Menu, Space, Typography } from 'antd'
import { getStoredToken, iamApi, setStoredToken } from '@/lib/iamApi'

const { Header, Sider, Content } = Layout

export function IamShell({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()

  useEffect(() => {
    if (!getStoredToken() && pathname !== '/login') {
      router.replace('/login')
    }
  }, [pathname, router])

  const handleLogout = async () => {
    try {
      await iamApi.logout()
    } catch {
      /* ignore */
    }
    setStoredToken(null)
    router.replace('/login')
  }

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Sider width={240} theme="dark" style={{ background: '#101A2B' }}>
        <div style={{ padding: '20px 18px', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
          <Typography.Text strong style={{ color: '#00BFFF', fontSize: 15, letterSpacing: 0.4 }}>
            AQIVO IAM
          </Typography.Text>
          <div style={{ color: '#94a3b8', fontSize: 11 }}>Identity &amp; Access Control</div>
        </div>
        <Menu
          theme="dark"
          mode="inline"
          selectedKeys={[pathname]}
          style={{ background: '#101A2B', marginTop: 8 }}
          items={[
            { key: '/', icon: <DashboardOutlined />, label: <Link href="/">Overview</Link> },
            { key: '/identity', icon: <ApartmentOutlined />, label: <Link href="/identity">Organizations &amp; Users</Link> },
            { key: '/access', icon: <KeyOutlined />, label: <Link href="/access">Roles &amp; Policies</Link> },
            { key: '/sessions', icon: <LaptopOutlined />, label: <Link href="/sessions">Active Sessions</Link> },
            { key: '/security', icon: <AuditOutlined />, label: <Link href="/security">Audit &amp; Products</Link> },
          ]}
        />
      </Sider>
      <Layout>
        <Header style={{ background: '#ffffff', borderBottom: '1px solid #e7ecf2', display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 24px' }}>
          <Space>
            <SafetyCertificateOutlined style={{ color: '#0095D4', fontSize: 18 }} />
            <Typography.Text strong>Centralized Security Administration</Typography.Text>
          </Space>
          <Button icon={<LogoutOutlined />} onClick={() => void handleLogout()}>
            Sign Out
          </Button>
        </Header>
        <Content style={{ padding: 24, background: '#f7f9fc' }}>{children}</Content>
      </Layout>
    </Layout>
  )
}
