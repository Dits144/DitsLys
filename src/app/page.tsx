import { DitsLysApp } from "@/components/DitsLysApp";
import { PlayerProvider } from "@/context/PlayerContext";

export default function HomePage() {
  return (
    <PlayerProvider>
      <DitsLysApp />
    </PlayerProvider>
  );
}
