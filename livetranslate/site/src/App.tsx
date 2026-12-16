import { lazy, Suspense } from 'react';
import BackgroundVideo from './components/BackgroundVideo';
import BackgroundStill from './components/BackgroundStill';
import Listen from './pages/Listen';
import { useRouter, matchPath } from './router';

// Só a página do ouvinte (/{slug}, aberta pelo QR no celular) vai no pacote principal.
// O resto carrega sob demanda — antes o celular baixava admin, cobrança, plataforma e
// a landing inteira (~770 KB) só para ouvir a tradução (HANDOFF §32, item 11).
const Landing = lazy(() => import('./pages/Landing'));
const Signup = lazy(() => import('./pages/auth/Signup'));
const Login = lazy(() => import('./pages/auth/Login'));
const Recover = lazy(() => import('./pages/auth/Recover'));
const Invite = lazy(() => import('./pages/auth/Invite'));
const Admin = lazy(() => import('./pages/admin/Admin'));
const Platform = lazy(() => import('./pages/admin/Platform'));
const Testimonials = lazy(() => import('./pages/Testimonials'));
const Broadcast = lazy(() => import('./pages/admin/Broadcast'));
const Privacy = lazy(() => import('./pages/Legal').then(m => ({ default: m.Privacy })));
const Terms = lazy(() => import('./pages/Legal').then(m => ({ default: m.Terms })));
const Screen = lazy(() => import('./pages/Screen'));   // telão / OBS (16/12)

/** Caminhos do produto — tudo que sobrar de 1 segmento é slug de igreja (/{slug}). */
const RESERVED = new Set(['signup', 'login', 'recover', 'admin', 'platform', 'invite', 'broadcast', 'assets', 'terms', 'privacy', 'testimonials', 'screen']);
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,}$/;

export default function App() {
  const { path } = useRouter();
  const invite = matchPath('/invite/:token', path);
  const bc = matchPath('/broadcast/:slug', path);
  const screen = matchPath('/screen/:slug', path);
  const seg = path.split('/').filter(Boolean);
  const slug = seg.length === 1 && !RESERVED.has(seg[0]) && SLUG_RE.test(seg[0]) ? seg[0] : null;

  let page: React.ReactNode;
  if (path === '/signup') page = <Signup />;
  else if (path === '/login') page = <Login />;
  else if (path === '/recover') page = <Recover />;
  else if (path === '/admin') page = <Admin />;
  else if (path === '/platform') page = <Platform />;
  else if (path === '/testimonials') page = <Testimonials />;
  else if (path === '/privacy') page = <Privacy />;
  else if (path === '/terms') page = <Terms />;
  else if (invite) page = <Invite token={invite.token} />;
  else if (bc) page = <Broadcast slug={bc.slug} />;
  else if (screen && SLUG_RE.test(screen.slug)) page = <Screen slug={screen.slug} />;
  else if (slug) page = <Listen slug={slug} />;
  else page = <Landing />;

  // App logado: fundo ESTÁTICO (cruz de madeira) — o vídeo em loop piscava na tela
  // de trabalho (feedback do operador, culto de 06/09). A landing continua com vídeo.
  const isApp = !!bc || path === '/admin' || path === '/platform';
  return (
    <div className="relative min-h-screen w-full">
      {isApp && <BackgroundStill src="/assets/cross-bg.jpg" srcPortrait="/assets/cross-bg-portrait.jpg" dim={0.5} />}
      {slug && <BackgroundVideo src="/assets/app-bg.mp4" poster="/assets/app-bg.jpg"
        srcPortrait="/assets/app-bg-portrait.mp4" posterPortrait="/assets/app-bg-portrait.jpg" dim={0.62} />}
      {!isApp && !slug && !screen && <BackgroundVideo />}
      <Suspense fallback={null}>{page}</Suspense>
    </div>
  );
}
