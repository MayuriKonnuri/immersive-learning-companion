import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { User, Mail, GraduationCap, Pencil, LogOut, Save, X, IdCard } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import PageHeader from '../components/layout/PageHeader'
import SecuritySection from '../components/profile/SecuritySection'
import HelpSupportSection from '../components/profile/HelpSupportSection'

const fieldStyle = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '10px 14px',
  borderRadius: '12px',
  fontSize: '13.5px',
  border: '1px solid #E7D5B4',
}

/**
 * Profile
 * --------
 * Everything on this page comes from the currently authenticated
 * student via useAuth() — never hard-coded demo data. Whoever is
 * actually logged in (e.g. Mayuri / mayuri@example.com) is who appears
 * here, because `user` is read straight from AuthContext, which itself
 * comes from authService's session lookup.
 *
 * "College / Course / Year" weren't collected at Sign Up (kept that
 * form uncluttered, per spec) — they're editable here instead, and
 * default to "Not set" until the student fills them in.
 *
 * Below Personal Information, Security (Change Password / Forgot
 * Password) and Help & Support (Report a Problem / My Tickets) are
 * their own separate cards/components — see
 * components/profile/SecuritySection.jsx and
 * components/profile/HelpSupportSection.jsx. Both are frontend-only
 * pieces wired to services/authService.js and services/supportService.js
 * respectively, which are the seams a backend teammate connects to
 * later; neither section touches this component's own state.
 */
export const Profile = () => {
  const { user, logout, updateProfile } = useAuth()
  const navigate = useNavigate()

  const [isEditing, setIsEditing] = useState(false)
  const [form, setForm] = useState({
    name: user?.name || '',
    college: user?.college || '',
    course: user?.course || '',
    year: user?.year || '',
  })
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')

  const startEditing = () => {
    setForm({
      name: user?.name || '',
      college: user?.college || '',
      course: user?.course || '',
      year: user?.year || '',
    })
    setError('')
    setIsEditing(true)
  }

  const handleSave = async (e) => {
    e.preventDefault()
    if (!form.name.trim()) {
      setError('Name cannot be empty.')
      return
    }
    setIsSaving(true)
    setError('')
    try {
      // updateProfile() -> AuthContext -> authService.updateProfile().
      // Same seam as login/signup: swap the service body for a real API
      // call later and this component doesn't change.
      await updateProfile({
        name: form.name.trim(),
        college: form.college.trim(),
        course: form.course.trim(),
        year: form.year.trim(),
      })
      setIsEditing(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save changes.')
    } finally {
      setIsSaving(false)
    }
  }

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  const initials = (user?.name || '?')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('')

  return (
    <div style={{ width: '100%', height: '100%', padding: '24px', boxSizing: 'border-box', overflowY: 'auto', backgroundColor: '#FAF7F0' }}>
      <div style={{ width: '100%', maxWidth: '640px', margin: '0 auto' }}>
        <PageHeader icon={User} title="Profile" subtitle="Your account details." />

        <div className="bg-magenta-50 rounded-2xl border border-magenta-200 shadow-soft" style={{ padding: '24px', marginBottom: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '18px' }}>
            <div className="bg-magenta-50 rounded-xl flex items-center justify-center text-magenta-700 flex-shrink-0" style={{ width: '34px', height: '34px' }}>
              <IdCard size={16} />
            </div>
            <h2 className="font-bold text-espresso-900" style={{ fontSize: '15.5px' }}>
              Personal Information
            </h2>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '20px' }}>
            <div
              className="bg-gradient-to-br from-magenta-500 to-marigold-500 text-white font-bold rounded-full flex items-center justify-center flex-shrink-0"
              style={{ width: '56px', height: '56px', fontSize: '18px' }}
            >
              {initials || 'U'}
            </div>
            <div style={{ minWidth: 0 }}>
              <div className="font-bold text-espresso-900 truncate" style={{ fontSize: '17px' }}>
                {user?.name || 'Student'}
              </div>
              <div className="text-[13px] text-espresso-500 truncate">{user?.email || ''}</div>
            </div>
          </div>

          {isEditing ? (
            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label className="text-xs font-medium text-espresso-500" style={{ display: 'block', marginBottom: '6px' }}>
                  Full Name
                </label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  className="focus:outline-none focus:border-magenta-400 focus:ring-2 focus:ring-magenta-100" style={fieldStyle}
                />
              </div>
              <div>
                <label className="text-xs font-medium text-espresso-500" style={{ display: 'block', marginBottom: '6px' }}>
                  College / University
                </label>
                <input
                  type="text"
                  value={form.college}
                  onChange={(e) => setForm((f) => ({ ...f, college: e.target.value }))}
                  placeholder="e.g. XYZ Institute of Technology"
                  className="focus:outline-none focus:border-magenta-400 focus:ring-2 focus:ring-magenta-100" style={fieldStyle}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))', gap: '12px' }}>
                <div>
                  <label className="text-xs font-medium text-espresso-500" style={{ display: 'block', marginBottom: '6px' }}>
                    Course / Branch
                  </label>
                  <input
                    type="text"
                    value={form.course}
                    onChange={(e) => setForm((f) => ({ ...f, course: e.target.value }))}
                    placeholder="e.g. Computer Science"
                    className="focus:outline-none focus:border-magenta-400 focus:ring-2 focus:ring-magenta-100" style={fieldStyle}
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-espresso-500" style={{ display: 'block', marginBottom: '6px' }}>
                    Year
                  </label>
                  <input
                    type="text"
                    value={form.year}
                    onChange={(e) => setForm((f) => ({ ...f, year: e.target.value }))}
                    placeholder="e.g. 2nd Year"
                    className="focus:outline-none focus:border-magenta-400 focus:ring-2 focus:ring-magenta-100" style={fieldStyle}
                  />
                </div>
              </div>

              {error && <p style={{ color: '#C11750', fontSize: '12px', margin: 0 }}>{error}</p>}

              <div style={{ display: 'flex', gap: '10px', marginTop: '4px' }}>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="flex items-center gap-1.5 bg-gradient-to-r from-marigold-500 to-magenta-600 text-white font-semibold rounded-2xl disabled:opacity-60"
                  style={{ padding: '9px 18px', fontSize: '13px' }}
                >
                  <Save size={14} /> {isSaving ? 'Saving…' : 'Save Changes'}
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="flex items-center gap-1.5 text-espresso-600 font-semibold rounded-2xl border border-cream-300 hover:bg-cream-200"
                  style={{ padding: '9px 18px', fontSize: '13px' }}
                >
                  <X size={14} /> Cancel
                </button>
              </div>
            </form>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <InfoRow icon={User} label="Full Name" value={user?.name || '—'} />
              <InfoRow icon={Mail} label="Email" value={user?.email || '—'} />
              <InfoRow
                icon={GraduationCap}
                label="Student Information"
                value={
                  [user?.course, user?.year, user?.college].filter(Boolean).join(' · ') || 'Not set yet'
                }
              />

              <button
                type="button"
                onClick={startEditing}
                className="flex items-center gap-1.5 text-magenta-700 font-semibold rounded-2xl border border-magenta-200 bg-magenta-50 hover:bg-magenta-100 hover:border-magenta-300 transition-colors duration-150"
                style={{ padding: '9px 18px', fontSize: '13px', width: 'fit-content', marginTop: '4px' }}
              >
                <Pencil size={14} /> Edit Profile
              </button>
            </div>
          )}
        </div>

        <SecuritySection />
        <HelpSupportSection />

        <button
          type="button"
          onClick={handleLogout}
          className="flex items-center gap-2 text-magenta-700 font-semibold rounded-2xl border border-magenta-200 bg-white hover:bg-magenta-50 transition-colors duration-150"
          style={{ padding: '11px 20px', fontSize: '13.5px' }}
        >
          <LogOut size={16} /> Log Out
        </button>
      </div>
    </div>
  )
}

const InfoRow = ({ icon: Icon, label, value }) => (
  <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
    <div className="bg-magenta-50 rounded-xl flex items-center justify-center text-magenta-700 flex-shrink-0" style={{ width: '34px', height: '34px' }}>
      <Icon size={16} />
    </div>
    <div>
      <div className="text-[11px] text-espresso-500">{label}</div>
      <div className="text-[13.5px] font-semibold text-espresso-900">{value}</div>
    </div>
  </div>
)

export default Profile
