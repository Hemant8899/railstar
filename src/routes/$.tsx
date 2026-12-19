import { createFileRoute, redirect } from "@tanstack/react-router";

// Unknown legacy links (including "/train status") should return visitors
// to the real train-search screen instead of showing a dead-end 404 page.
export const Route = createFileRoute("/$")({
  beforeLoad: () => {
    throw redirect({
      to: "/",
      hash: "train-search",
    });
  },
});
