import { lazy, Suspense } from 'react'
import { Route, Routes, Navigate } from 'react-router-dom'
import { PatientLayout } from './components/Layout'
import Landing from './pages/Landing'
import Emergency from './pages/Emergency'
const LocationPage = lazy(() => import('./pages/Location'))
import Finding from './pages/Finding'
const Results = lazy(() => import('./pages/Results'))
const Journey = lazy(() => import('./pages/Journey'))
import { StaffLogin } from './pages/Auth'
const StaffDashboard = lazy(() => import('./pages/staff/Dashboard'))

export default function App() {
  return (
    <Suspense fallback={<div className="grid min-h-[60vh] place-items-center text-sm text-ink-600" role="status">Loading…</div>}>
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route element={<PatientLayout />}>
        <Route path="/emergency" element={<Emergency />} />
        <Route path="/location" element={<LocationPage />} />
        <Route path="/finding" element={<Finding />} />
        <Route path="/results" element={<Results />} />
        <Route path="/journey" element={<Journey />} />
      </Route>
      <Route path="/staff/login" element={<StaffLogin />} />
      <Route path="/staff" element={<StaffDashboard />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </Suspense>
  )
}
