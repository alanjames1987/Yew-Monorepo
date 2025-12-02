import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Yew Search: Account',
  description: 'Manage your account settings.',
};

export default function AccountPage() {
  return (
    <div className="flex flex-1 items-center justify-center">
      <div className="flex flex-col items-center gap-1 text-center">
        <h1 className="text-4xl font-bold">Account Page</h1>

        <p>This page will show the current account.</p>

        <p>It will not allow you to change anything for the first version.</p>

        <p>It will allow you to sign out.</p>
      </div>
    </div>
  );
}
