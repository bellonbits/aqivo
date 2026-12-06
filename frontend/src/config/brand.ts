/**
 * Centralized brand tokens and identity configuration for Aqivo
 */

export const brand = {
  name: 'Aqivo',
  fullName: 'Aqivo',
  storeName: 'Aqivo Store',
  domain: 'aqivo.shop',
  url: 'https://aqivo.shop',
  tagline: 'We Build the Technology Behind Growing Businesses.',
  description:
    'Aqivo is a technology partner that helps startups and growing businesses design, build, and scale software, data, and AI systems while creating the technical foundations and teams required for long-term growth.',
  supportEmail: 'info@aqivo.shop',
  supportName: 'Aqivo Advisory & Engineering',
  copyright: '© 2026 Aqivo',
  assets: {
    logo: '/brand/aqivo-logo.png',
    logoWhite: '/brand/aqivo-logo-white.png',
    mark: '/brand/aqivo-mark.png',
    markWhite: '/brand/aqivo-mark-white.png',
    favicon: '/favicon.ico',
    faviconSvg: '/favicon.svg',
    touchIcon: '/apple-touch-icon.png',
    ogImage: '/brand/aqivo-og.png',
  },
  colors: {
    primary: '#0A74CC', // Sky Azure Blue
    secondary: '#4DB8FF',
    accent: '#D2FF3A', // Lime Chartreuse
    navy: '#0F172A',
    background: '#080D1A',
    white: '#FFFFFF',
    text: '#E2E8F0',
    muted: '#64748B',
    border: 'rgba(255, 255, 255, 0.08)',
    success: '#10B981',
    warning: '#F59E0B',
    error: '#EF4444',
  }
} as const

export type BrandConfig = typeof brand
