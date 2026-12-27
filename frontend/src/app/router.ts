import { createBrowserRouter } from 'react-router'
import { routeObjects } from './routeObjects'
import { takeTheMarkOut } from './whereFrom'

/* The query the page was opened with, read and freed of the mark of a Facebook post BEFORE the router below is made,
 * which is the whole of the order of these two lines (`takeTheMarkOut`). */
export const openedWith = takeTheMarkOut(window)

/* THE PORTAL'S ROUTER, in a module of its own because it has two readers: the page, through `App`, and the
 * one reload after a deploy, which reads the page again at the address the router has under way
 * (`app/staleChunks.ts`, `main.tsx`). */
export const router = createBrowserRouter(routeObjects)
