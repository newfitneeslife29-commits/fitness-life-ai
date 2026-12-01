import { lazy, Suspense } from 'react';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { I18nProvider } from './lib/i18n';
import { AuthProvider, useAuth } from './lib/auth';
import { Layout } from './components/Layout';
import { Dashboard } from './pages/Dashboard';
import { Login } from './pages/Login';

// Each tool is its own chunk: tools can be updated independently and the
// first load stays small on phones.
const CreateVideo = lazy(() => import('./pages/CreateVideo'));
const Ideas = lazy(() => import('./pages/Ideas'));
const ScriptPage = lazy(() => import('./pages/ScriptPage'));
const VoicePage = lazy(() => import('./pages/VoicePage'));
const Clips = lazy(() => import('./pages/Clips'));
const EditorHome = lazy(() => import('./pages/EditorHome'));
const Editor = lazy(() => import('./pages/Editor'));
const MusicPage = lazy(() => import('./pages/MusicPage'));
const ImagesPage = lazy(() => import('./pages/ImagesPage'));
const Scanner3D = lazy(() => import('./pages/Scanner3D'));
const Subtitles = lazy(() => import('./pages/Subtitles'));
const Thumbnails = lazy(() => import('./pages/Thumbnails'));
const Projects = lazy(() => import('./pages/Projects'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));

function Gate() {
  const { account, ready } = useAuth();
  if (!ready) return <div className="flex h-screen items-center justify-center"><Loader2 className="size-6 animate-spin text-brand" /></div>;
  if (!account) return <Login />;
  return (
    <Layout>
      <Suspense fallback={<div className="flex h-64 items-center justify-center"><Loader2 className="size-6 animate-spin text-brand" /></div>}>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/create" element={<CreateVideo />} />
          <Route path="/ideas" element={<Ideas />} />
          <Route path="/script" element={<ScriptPage />} />
          <Route path="/voice" element={<VoicePage />} />
          <Route path="/clips" element={<Clips />} />
          <Route path="/editor" element={<EditorHome />} />
          <Route path="/editor/:id" element={<Editor />} />
          <Route path="/music" element={<MusicPage />} />
          <Route path="/images" element={<ImagesPage />} />
          <Route path="/3d" element={<Scanner3D />} />
          <Route path="/subtitles" element={<Subtitles />} />
          <Route path="/thumbnails" element={<Thumbnails />} />
          <Route path="/projects" element={<Projects />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </Layout>
  );
}

export function App() {
  return (
    <I18nProvider>
      <AuthProvider>
        <HashRouter><Gate /></HashRouter>
      </AuthProvider>
    </I18nProvider>
  );
}
