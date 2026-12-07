import { signOut } from "../(auth)/actions";

// Placeholder until Task 5 builds Discover (1) and the learner shell.
export default function DiscoverPage() {
  return (
    <main className="flex flex-col gap-gutter-md p-page-margin">
      <h1 className="text-headline-lg text-on-surface">Discover</h1>
      <form action={signOut}>
        <button type="submit" className="font-label text-label-lg text-primary hover:underline">
          Sign out
        </button>
      </form>
    </main>
  );
}
