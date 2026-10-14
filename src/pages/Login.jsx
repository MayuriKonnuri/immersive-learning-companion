import React from 'react'
import Auth from './Auth'

/**
 * Login
 * ------
 * Route entry point for /login. The actual card (and the ability to
 * flip to Sign Up without leaving the page) lives in Auth/AuthCard —
 * this just tells it which tab to start on.
 */
export const Login = () => <Auth initialMode="login" />

export default Login
