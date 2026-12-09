import { createBrowserRouter } from 'react-router'
import { routeObjects } from './routeObjects'

/* THE PORTAL'S ROUTER, in a module of its own because it has two readers: the page, through `App`, and the
 * one reload after a deploy, which reads the page again at the address the router has under way
 * (`app/staleChunks.ts`, `main.tsx`). */
export const router = createBrowserRouter(routeObjects)
