import { Suspense } from "react";
import { redirect } from "next/navigation";

interface SharePageProps {
  searchParams: Promise<{
    url?: string;
    text?: string;
    title?: string;
  }>;
}

function extractFirstUrl(...candidates: (string | undefined)[]): string | null {
  const urlRegex = /https?:\/\/[^\s]+/i;
  for (const value of candidates) {
    if (!value) continue;
    const match = value.match(urlRegex);
    if (match) return match[0];
  }
  return null;
}

async function ShareRedirect({ searchParams }: SharePageProps): Promise<never> {
  const params = await searchParams;
  const sharedUrl = extractFirstUrl(params.url, params.text, params.title);

  if (sharedUrl) {
    return redirect(`/?importUrl=${encodeURIComponent(sharedUrl)}`);
  }

  return redirect("/");
}

export default function ShareTargetPage({ searchParams }: SharePageProps) {
  return (
    <Suspense fallback={null}>
      <ShareRedirect searchParams={searchParams} />
    </Suspense>
  );
}
