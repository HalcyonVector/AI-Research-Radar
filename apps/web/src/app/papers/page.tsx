import { Suspense } from "react";
import { PapersExplorer } from "@/components/papers/explorer/PapersExplorer";

export default function PapersPage() {
  return (
    <Suspense>
      <PapersExplorer />
    </Suspense>
  );
}
