import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

export default async function AdminLogin({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="silk hidden lg:block" />
      <div className="flex items-center justify-center px-6 py-16">
        <div className="w-full max-w-sm">
          <div className="font-serif text-3xl tracking-[0.3em]">RONA BYTYQI</div>
          <div className="mt-1 text-[10px] uppercase tracking-[0.3em] text-gold">Atelier admin</div>
          <h1 className="mt-12 font-serif text-4xl font-light">Welcome back</h1>
          <p className="mt-2 text-sm text-stone">Sign in with your administrator account.</p>
          <LoginForm allowUsername={!!process.env.ADMIN_LOGIN_DOMAIN} next={sp.next?.startsWith("/admin") ? sp.next : "/admin"} initialError={sp.error === "forbidden" ? "This account does not have administrator access." : undefined} />
        </div>
      </div>
    </div>
  );
}
