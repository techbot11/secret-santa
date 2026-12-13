import { Route, Routes } from 'react-router'
import { SiteChrome } from './components/SiteChrome'
import { NotFound, RequireAuth } from './components/layout'
import { Landing } from './pages/Landing'
import { Profile, SignIn, Verify } from './pages/Auth'
import { CreateEvent, EditEvent } from './pages/EventForm'
import { Join } from './pages/Join'
import { Dashboard, MyEvents } from './pages/Events'
import { Participants } from './pages/Participants'
import { Recipient, Reveal, Wishlist } from './pages/Santa'

export function App() {
  return (
    <>
      <SiteChrome />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/signin" element={<SignIn />} />
        <Route path="/auth/verify" element={<Verify />} />
        <Route path="/new" element={<CreateEvent />} />
        <Route path="/join/:code" element={<Join />} />
        <Route element={<RequireAuth />}>
          <Route path="/events" element={<MyEvents />} />
          <Route path="/me" element={<Profile />} />
          <Route path="/e/:id" element={<Dashboard />} />
          <Route path="/e/:id/edit" element={<EditEvent />} />
          <Route path="/e/:id/participants" element={<Participants />} />
          <Route path="/e/:id/reveal" element={<Reveal />} />
          <Route path="/e/:id/recipient" element={<Recipient />} />
          <Route path="/e/:id/wishlist" element={<Wishlist />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </>
  )
}
