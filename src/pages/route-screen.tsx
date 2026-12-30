import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'

/** A page with nothing to show yet, or an unknown address. */
export function RouteScreen({ title = 'Not found', description = 'This screen is not available.' }: { title?: string; description?: string }) {
  return <section className="py-8">
    <Empty className="border">
      <EmptyHeader>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent><Button asChild variant="outline"><Link to="/">Back to call desk</Link></Button></EmptyContent>
    </Empty>
  </section>
}
