/** خريطة التطبيق: أي عنوان يعرض أي شاشة. */
import { Route, Routes } from 'react-router-dom'
import AppShell from './components/AppShell'
import RequireAuth from './features/auth/RequireAuth'
import AddItemPage from './pages/AddItemPage'
import ComingSoonPage from './pages/ComingSoonPage'
import HomePage from './pages/HomePage'
import ListPage from './pages/ListPage'
import LoginPage from './pages/LoginPage'

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      {/* كل ما بالداخل يحتاج مستخدماً مسجلاً ويحصل على شريط التبويبات */}
      <Route element={<RequireAuth />}>
        <Route element={<AppShell />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/lists/:listId" element={<ListPage />} />
          <Route path="/lists/:listId/add" element={<AddItemPage />} />
          <Route path="/suggestions" element={<ComingSoonPage title="Suggestions" />} />
          <Route path="/household" element={<ComingSoonPage title="Household" />} />
        </Route>
      </Route>
    </Routes>
  )
}