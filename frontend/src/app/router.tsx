import { createBrowserRouter, Navigate } from 'react-router'
import { Layout } from './Layout'
import { MeetingsPage } from '@/features/meetings/MeetingsPage'

export const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { index: true, element: <Navigate to="/meetings" replace /> },
      { path: 'meetings', element: <MeetingsPage /> },
    ],
  },
])
