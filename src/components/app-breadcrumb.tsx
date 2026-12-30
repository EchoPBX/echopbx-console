import { Fragment, useEffect } from 'react'
import { Link, useLocation } from 'react-router'
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from '@/components/ui/breadcrumb'
import { documentTitle, routeCrumbs } from '@/lib/navigation'

export function AppBreadcrumb({ tenantName, alert = '' }: { tenantName?: string; alert?: string }) {
  const { pathname } = useLocation()
  const crumbs = routeCrumbs(pathname, tenantName)
  const title = alert || documentTitle(crumbs)
  useEffect(() => {
    document.title = title
    return () => { document.title = 'EchoPBX' }
  }, [title])
  return <Breadcrumb className="min-w-0">
    <BreadcrumbList>
      {crumbs.map((crumb, index) => {
        const last = index === crumbs.length - 1
        // Phones show only the current page, to keep the header on one line.
        const narrow = last ? '' : 'hidden sm:inline-flex'
        return <Fragment key={index}>
          <BreadcrumbItem className={narrow}>
            {last ? <BreadcrumbPage>{crumb.label}</BreadcrumbPage>
              : crumb.to ? <BreadcrumbLink asChild><Link to={crumb.to}>{crumb.label}</Link></BreadcrumbLink>
                : <span>{crumb.label}</span>}
          </BreadcrumbItem>
          {!last && <BreadcrumbSeparator className="hidden sm:block" />}
        </Fragment>
      })}
    </BreadcrumbList>
  </Breadcrumb>
}
