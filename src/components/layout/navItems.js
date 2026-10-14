import { Home, FileText, Sparkles, Box, CheckSquare, BarChart3, User } from 'lucide-react'

/**
 * NAV_ITEMS
 * ----------
 * Single source of truth for the dashboard's navigation — used by both
 * Sidebar (desktop) and MobileNavigation (mobile drawer) so the two
 * never drift out of sync. `path` matches the routes registered in
 * App.jsx.
 */
export const NAV_ITEMS = [
  { path: '/home', label: 'Home', icon: Home },
  { path: '/materials', label: 'My Materials', icon: FileText },
  { path: '/ai-tutor', label: 'AI Tutor', icon: Sparkles },
  { path: '/ar-lab', label: '3D / AR Lab', icon: Box },
  { path: '/quizzes', label: 'Quizzes', icon: CheckSquare },
  { path: '/progress', label: 'Progress', icon: BarChart3 },
  { path: '/profile', label: 'Profile', icon: User },
]

export default NAV_ITEMS
