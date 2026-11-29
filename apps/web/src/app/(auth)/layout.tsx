import { Logo } from '@/components/logo';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="sf-dark flex min-h-screen flex-col items-center justify-center bg-background p-6">
      <div className="flex w-full flex-col items-center">
        <Logo className="mb-8" href="/" size="lg" />
        <div className="w-full max-w-md animate-fade-in">{children}</div>
      </div>
    </div>
  );
}
