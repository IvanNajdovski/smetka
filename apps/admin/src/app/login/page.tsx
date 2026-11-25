import { LoginForm } from '@/components/forms/login-form/login-form.component';

const LoginPage = () => {
  return (
    <main className="flex min-h-screen items-center justify-center px-6 py-12">
      <div className="w-full max-w-sm">
        <div className="flex items-baseline gap-2">
          <span className="font-brand text-2xl text-foreground">Сметка</span>
          <span className="rounded-chip bg-teal-soft px-2 py-0.5 text-[11px] font-medium text-teal">Admin</span>
        </div>
        <p className="mt-3 text-sm text-slate">Sign in with an admin account.</p>
        <div className="mt-8">
          <LoginForm />
        </div>
      </div>
    </main>
  );
};

export default LoginPage;
