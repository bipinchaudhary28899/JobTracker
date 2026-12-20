import { JtLoader } from "@/components/jt-loader";

// Shown while any signed-in page loads on the server. Pinned to the middle of the content area
// (the screen minus the sidebar on desktop, minus the top bar on mobile), whatever the page height.
export default function Loading() {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 top-14 z-20 grid place-items-center lg:left-60 lg:top-0">
      <JtLoader label="Loading" size={56} />
    </div>
  );
}
