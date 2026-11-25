import { Link } from '@/i18n/navigation';

import { AuthShell } from '@/components/layouts/auth-shell/auth-shell.component';
import { SignupForm } from '@/components/forms/signup-form/signup-form.component';

const SignupPage = () => {
  return (
    <AuthShell
      eyebrow="Sign up"
      title="Create your account"
      subtitle="Track what you actually spend and get told when your usual products go on promotion."
      footer={
        <>
          Already have an account?{' '}
          <Link href="/login" className="font-medium text-foreground hover:text-teal">
            Log in
          </Link>
        </>
      }
    >
      <SignupForm />
    </AuthShell>
  );
};

export default SignupPage;
