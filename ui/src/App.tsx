import { Mark } from "./components/Mark.tsx";

export function App() {
  return (
    <main className="grid min-h-dvh place-items-center p-8">
      <div className="flex items-center gap-3">
        <Mark size={32} title="ZenArch" />
        <p className="text-stone">Connecting to the live picture.</p>
      </div>
    </main>
  );
}
