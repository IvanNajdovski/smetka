import { Link } from '@/i18n/navigation';

import { AuthShell } from '@/components/layouts/auth-shell/auth-shell.component';
import { LoginForm } from '@/components/forms/login-form/login-form.component';

const LoginPage = () => {
  return (
    <AuthShell
      eyebrow="Sign in"
      title="Welcome back"
      subtitle="Sign in to see what you've actually been spending."
      footer={
        <>
          New here?{' '}
          <Link href="/signup" className="font-medium text-foreground hover:text-teal">
            Create an account
          </Link>
        </>
      }
    >
      <LoginForm />
    </AuthShell>
  );
};

export default LoginPage;
