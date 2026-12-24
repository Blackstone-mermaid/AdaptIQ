import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { AuthProvider, useAuth } from './context/AuthContext'
import Layout from './components/layout/Layout'
import LoginPage from './pages/LoginPage'
import RegisterPage from './pages/RegisterPage'
import OnboardingPage from './pages/OnboardingPage'
import DashboardPage from './pages/DashboardPage'
import QuizPage from './pages/QuizPage'
import AnalyticsPage from './pages/AnalyticsPage'
import ProgressPage from './pages/ProgressPage'
import ProfilePage from './pages/ProfilePage'
import RoomsPage from './pages/RoomsPage'
import RoomDetailPage from './pages/RoomDetailPage'
import TopicRoomPage from './pages/TopicRoomPage'
import LandingPage from './pages/LandingPage'
import DeveloperEvaluationPage from './pages/DeveloperEvaluationPage'

function PrivateRoute({ children }) {
  const { user, loading } = useAuth()
  if (loading) return <div style={{display:'flex',justifyContent:'center',alignItems:'center',minHeight:'100vh',background:'var(--bg)'}}><div style={{width:36,height:36,border:'3px solid var(--surface-alt)',borderTopColor:'var(--primary)',borderRadius:'50%',animation:'spin 0.8s linear infinite'}}/></div>
  if (!user) return <Navigate to="/login" replace />
  if (!user.onboarding_done) return <Navigate to="/onboarding" replace />
  return children
}
function PublicRoute({ children }) {
  const { user } = useAuth()
  return user ? <Navigate to="/dashboard" replace /> : children
}
function OnboardingRoute({ children }) {
  const { user, loading } = useAuth()
  if (loading) return null
  if (!user) return <Navigate to="/login" replace />
  if (user.onboarding_done) return <Navigate to="/dashboard" replace />
  return children
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Toaster position="top-right" toastOptions={{style:{fontFamily:'Source Sans 3,sans-serif',fontSize:'0.85rem'}}}/>
        <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
        <Routes>
          <Route path="/"           element={<LandingPage/>}/>
          <Route path="/login"      element={<PublicRoute><LoginPage/></PublicRoute>}/>
          <Route path="/register"   element={<PublicRoute><RegisterPage/></PublicRoute>}/>
          <Route path="/onboarding" element={<OnboardingRoute><OnboardingPage/></OnboardingRoute>}/>
          <Route element={<PrivateRoute><Layout/></PrivateRoute>}>
            <Route path="/dashboard"  element={<DashboardPage/>}/>
            <Route path="/quiz"       element={<QuizPage/>}/>
            <Route path="/analytics"  element={<AnalyticsPage/>}/>
            <Route path="/progress"   element={<ProgressPage/>}/>
            <Route path="/profile"    element={<ProfilePage/>}/>
            <Route path="/settings"   element={<ProfilePage/>}/>
            <Route path="/developer/evaluation" element={<DeveloperEvaluationPage/>}/>
            <Route path="/rooms"      element={<RoomsPage/>}/>
            <Route path="/rooms/:roomId" element={<RoomDetailPage/>}/>
            <Route path="/topics/:topicId" element={<TopicRoomPage/>}/>
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}
