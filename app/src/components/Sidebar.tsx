import Link from 'next/link';

export default function Sidebar() {
  return (
    <div>
      <Link href="/account">Account</Link>
      <br />
      <Link href="/workspace">Workspace</Link>
      <br />
      <Link href="/integration">Integration</Link>
      <br />
      <Link href="/conversation">Conversation</Link>
      <br />
      <Link href="/">Login</Link>
    </div>
  );
}
