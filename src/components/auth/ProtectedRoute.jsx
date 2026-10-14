import React from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'

/**
 * ProtectedRoute
 * ---------------
 * Guards every page that requires authentication (Home, Materials, AI
 * Tutor, AR Lab, Quizzes, Progress, Profile). A student who is not
 * logged in is redirected to /login instead of ever reaching the
 * dashboard's JSX. Used as a layout route in App.jsx, so anything
 * nested under it automatically gets this check.
 */
export const ProtectedRoute = () => {
  const { isAuthenticated, isLoading } = useAuth()
  const location = useLocation()

  if (isLoading) {
    // Brief moment while we check for a persisted session on first load.
    return (
      <div className="flex h-screen w-full items-center justify-center bg-cream-100 text-espresso-500 text-sm">
        Loading…
      </div>
    )
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  return <Outlet />
}

export default ProtectedRoute
