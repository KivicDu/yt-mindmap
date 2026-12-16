import { HOME_COPY, readHomeLocale } from './homeLocale'
import { t } from './i18n'
import { activeUiLocale } from './uiLocale'
import type { HomeLocale } from './homeLocale'

export interface RouteMetadata {
  title: string
  description: string
  robots: 'index,follow' | 'noindex,nofollow'
  canonical?: boolean
  socialUrl?: boolean
  language?: HomeLocale
}

const HOME_DESCRIPTION =
  'Paste a YouTube lecture link and get a mind map where every branch links back to the moment in the video it came from.'
const NOT_FOUND_TITLE = 'Page not found | yt-mindmap'
const NOT_FOUND_DESCRIPTION =
  'The page you are looking for does not exist or has moved. Your saved maps are safe.'

const routeMetadata: Record<string, RouteMetadata> = {
  '/': {
    title: 'yt-mindmap — YouTube lectures as timestamped mind maps',
    description: HOME_DESCRIPTION,
    robots: 'index,follow',
    canonical: true,
    language: 'en',
  },
  '/privacy': {
    title: 'Quyền riêng tư | yt-mindmap',
    description: 'Tìm hiểu cách yt-mindmap xử lý và bảo vệ dữ liệu của bạn.',
    robots: 'index,follow',
    canonical: true,
  },
  '/terms': {
    title: 'Điều khoản sử dụng | yt-mindmap',
    description: 'Điều khoản sử dụng dịch vụ yt-mindmap.',
    robots: 'index,follow',
    canonical: true,
  },
  '/contact': {
    title: 'Liên hệ | yt-mindmap',
    description: 'Thông tin liên hệ và hỗ trợ cho người dùng yt-mindmap.',
    robots: 'index,follow',
    canonical: true,
  },
}

const privateRoutes: Record<string, string> = {
  '/app': 'Không gian học tập | yt-mindmap',
  '/dashboard': 'Dashboard | yt-mindmap',
  '/login': 'Đăng nhập | yt-mindmap',
  '/register': 'Tạo tài khoản | yt-mindmap',
  '/verify-email': 'Xác minh email | yt-mindmap',
  '/confirm-email-change': 'Xác nhận đổi email | yt-mindmap',
  '/forgot-password': 'Quên mật khẩu | yt-mindmap',
  '/reset-password': 'Đặt lại mật khẩu | yt-mindmap',
}

export function getRouteMetadata(pathname: string): RouteMetadata {
  const path = pathname.replace(/\/+$/, '') || '/'
  const known = routeMetadata[path]
  if (known) return { ...known, title: t(known.title), description: t(known.description) }

  if (/^\/s\/[^/]+$/i.test(path)) {
    return {
      title: t('Sơ đồ tư duy được chia sẻ | yt-mindmap'),
      description: t('Xem sơ đồ tư duy và nội dung học tập được chia sẻ bằng yt-mindmap.'),
      robots: 'noindex,nofollow',
      socialUrl: true,
    }
  }

  if (/^\/app\/[^/]+\/practice$/.test(path)) {
    return {
      title: `${t('Ôn tập')} | yt-mindmap`,
      description: t('Ôn tập bài giảng đã lưu trên yt-mindmap.'),
      robots: 'noindex,nofollow',
    }
  }

  if (path === '/app' || /^\/app\/[^/]+$/.test(path)) {
    return {
      title: t(privateRoutes['/app']),
      description: t('Không gian làm việc cá nhân trên yt-mindmap.'),
      robots: 'noindex,nofollow',
    }
  }

  const title = privateRoutes[path]
  if (title) {
    return {
      title: t(title),
      description: t('Tài khoản yt-mindmap.'),
      robots: 'noindex,nofollow',
    }
  }

  return {
    title: NOT_FOUND_TITLE,
    description: NOT_FOUND_DESCRIPTION,
    robots: 'noindex,nofollow',
    language: 'en',
  }
}

function setMeta(selector: string, attribute: 'name' | 'property', key: string, content: string) {
  let element = document.head.querySelector<HTMLMetaElement>(selector)
  if (!element) {
    element = document.createElement('meta')
    element.setAttribute(attribute, key)
    document.head.appendChild(element)
  }
  element.content = content
}

export function applyRouteMetadata(metadata: RouteMetadata, pathname: string): void {
  const canonicalPath = pathname.replace(/\/+$/, '') || '/'
  const homeLocale = canonicalPath === '/' ? readHomeLocale() : null
  const homeCopy = homeLocale ? HOME_COPY[homeLocale] : null
  const activeMetadata = homeCopy
    ? {
        ...metadata,
        title: homeCopy.pageTitle,
        description: homeCopy.pageDescription,
        language: homeLocale,
      }
    : metadata

  document.documentElement.lang = activeMetadata.language ?? activeUiLocale()
  document.documentElement.dir = activeMetadata.language === 'ar' ? 'rtl' : 'ltr'
  document.title = activeMetadata.title
  setMeta(
    'meta[property="og:locale"]',
    'property',
    'og:locale',
    homeCopy?.ogLocale ?? (activeUiLocale() === 'vi' ? 'vi_VN' : 'en_US'),
  )
  setMeta('meta[name="description"]', 'name', 'description', activeMetadata.description)
  setMeta('meta[name="robots"]', 'name', 'robots', activeMetadata.robots)
  setMeta('meta[property="og:title"]', 'property', 'og:title', activeMetadata.title)
  setMeta(
    'meta[property="og:description"]',
    'property',
    'og:description',
    activeMetadata.description,
  )

  const canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (activeMetadata.canonical) {
    const link = canonical ?? document.createElement('link')
    link.rel = 'canonical'
    link.href = new URL(canonicalPath, window.location.origin).href
    if (!canonical) document.head.appendChild(link)
  } else {
    canonical?.remove()
  }

  const socialUrl = document.head.querySelector<HTMLMetaElement>('meta[property="og:url"]')
  if (activeMetadata.canonical || activeMetadata.socialUrl) {
    setMeta(
      'meta[property="og:url"]',
      'property',
      'og:url',
      new URL(canonicalPath, window.location.origin).href,
    )
  } else {
    socialUrl?.remove()
  }
}
