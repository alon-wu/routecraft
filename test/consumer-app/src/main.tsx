import { createRoot } from 'react-dom/client'
import { createBrowserRouter, createHashRouter, RouterProvider } from 'react-router'
import './style.css'
import routes from 'virtual:routecraft'

const router = import.meta.env.MODE === 'pages' ? createHashRouter(routes) : createBrowserRouter(routes)
createRoot(document.getElementById('root')!).render(<RouterProvider router={router} />)
