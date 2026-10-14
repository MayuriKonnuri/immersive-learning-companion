import React from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import { MaterialsProvider } from './context/MaterialsContext'
import ProtectedRoute from './components/auth/ProtectedRoute'
import PublicRoute from './components/auth/PublicRoute'
import AppLayout from './components/layout/AppLayout'

import Login from './pages/Login'
import Signup from './pages/Signup'
import Home from './pages/Home'
import Materials from './pages/Materials'
import AITutor from './pages/AITutor'
import ARLab from './pages/ARLab'
import Quizzes from './pages/Quizzes'
import Progress from './pages/Progress'
import Profile from './pages/Profile'

/**
 * RootRedirect
 * -------------
 * Handles the bare "/" path: send an already-authenticated student
 * straight to the dashboard, everyone else to Login. Sits inside
 * AuthProvider so useAuth() is available.
 */
const RootRedirect = () => {
  const { isAuthenticated, isLoading } = useAuth()
  if (isLoading) return null
  return <Navigate to={isAuthenticated ? '/home' : '/login'} replace />
}

/**
 * App
 * ----
 * Full application flow:
 *
 *   /            -> redirect based on auth state
 *   /login        -> Login/Sign Up card, PublicRoute-guarded
 *   /signup       -> same card, started on the Sign Up tab
 *   everything    -> ProtectedRoute -> AppLayout (sidebar/topbar) -> page
 *   else          -> ProtectedRoute -> AppLayout -> page
 *
 * A student can never reach Home/Materials/AI Tutor/AR Lab/Quizzes/
 * Progress/Profile without a valid session — ProtectedRoute redirects
 * to /login instead of rendering any of them.
 */
export const App = () => {
  return (
    <AuthProvider>
      <MaterialsProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<RootRedirect />} />

            <Route
              path="/login"
              element={
                <PublicRoute>
                  <Login />
                </PublicRoute>
              }
            />
            <Route
              path="/signup"
              element={
                <PublicRoute>
                  <Signup />
                </PublicRoute>
              }
            />

            <Route element={<ProtectedRoute />}>
              <Route element={<AppLayout />}>
                <Route path="/home" element={<Home />} />
                <Route path="/materials" element={<Materials />} />
                <Route path="/ai-tutor" element={<AITutor />} />
                <Route path="/ar-lab" element={<ARLab />} />
                <Route path="/quizzes" element={<Quizzes />} />
                <Route path="/progress" element={<Progress />} />
                <Route path="/profile" element={<Profile />} />
              </Route>
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </MaterialsProvider>
    </AuthProvider>
  )
}

export default App
