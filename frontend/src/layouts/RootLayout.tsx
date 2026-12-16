import { t } from '../lib/i18n'
import { Suspense, useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { applyRouteMetadata, getRouteMetadata } from '../lib/seo'
import { useUiLocale } from '../lib/uiLocale'
import './RootLayout.css'

function RootLayout() {
  const { pathname } = useLocation()
  const locale = useUiLocale()

  useEffect(() => {
    applyRouteMetadata(getRouteMetadata(pathname), pathname)
  }, [pathname, locale])

  return (
    <div className="root-layout">
      <Suspense fallback={<div className="route-loading" role="status">{t("Đang mở trang…")}</div>}>
        <Outlet />
      </Suspense>
    </div>
  )
}

export default RootLayout
