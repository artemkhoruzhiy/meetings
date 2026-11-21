import { createBrowserRouter, Navigate } from 'react-router'
import { Layout } from './Layout'
import { RequireAuth } from './RequireAuth'
import { LoginPage } from '@/features/auth/LoginPage'
import { RegisterPage } from '@/features/auth/RegisterPage'
import { MeetingsPage } from '@/features/meetings/MeetingsPage'

export const router = createBrowserRouter([
  { path: 'login', element: <LoginPage /> },
  { path: 'register', element: <RegisterPage /> },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <Layout />,
        children: [
          { index: true, element: <Navigate to="/meetings" replace /> },
          { path: 'meetings', element: <MeetingsPage /> },
        ],
      },
    ],
  },
])
