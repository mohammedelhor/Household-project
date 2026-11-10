/** خريطة التطبيق: أي عنوان يعرض أي شاشة. */
import { Route, Routes } from 'react-router-dom'
import AppShell from './components/AppShell'
import RequireAuth from './features/auth/RequireAuth'
import AddItemPage from './pages/AddItemPage'
import HomePage from './pages/HomePage'
import HouseholdPage from './pages/HouseholdPage'
import ListPage from './pages/ListPage'
import LoginPage from './pages/LoginPage'
import SuggestionsPage from './pages/SuggestionsPage'
import SettingsPage from './pages/SettingsPage'
import ListsPage from './pages/ListsPage'

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      {/* كل ما بالداخل يحتاج مستخدماً مسجلاً ويحصل على شريط التبويبات */}
      <Route element={<RequireAuth />}>
        <Route element={<AppShell />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/lists" element={<ListsPage />} />
          <Route path="/lists/:listId" element={<ListPage />} />
          <Route path="/lists/:listId/add" element={<AddItemPage />} />
          <Route path="/suggestions" element={<SuggestionsPage />} />
          <Route path="/household" element={<HouseholdPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Route>
      </Route>
    </Routes>
  )
}