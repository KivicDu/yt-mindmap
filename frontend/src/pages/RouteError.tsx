import { useRouteError } from 'react-router-dom'
import ErrorScreen from '../components/ErrorScreen'

/** Rendered by the router when a route throws outside the React tree's boundary. */
function RouteError() {
  const error = useRouteError()
  console.error('Route error', error)

  return <ErrorScreen />
}

export default RouteError
