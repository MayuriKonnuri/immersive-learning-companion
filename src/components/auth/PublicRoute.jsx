import React from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'

/**
 * PublicRoute
 * ------------
 * Wraps /login and /signup. If a student is already authenticated (e.g.
 * they still have a valid session and type /login into the address bar
 * directly), send them straight to the dashboard instead of showing the
 * auth card again.
 */
export const PublicRoute = ({ children }) => {
  const { isAuthenticated, isLoading } = useAuth()

  if (isLoading) return null
  if (isAuthenticated) return <Navigate to="/home" replace />

  return children
}

export default PublicRoute
