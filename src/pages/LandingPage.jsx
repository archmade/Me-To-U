import Hero from "../components/Hero";
import LoveNote from "../components/LoveNote";
import { navigate } from "../router";

export default function LandingPage() {
  return (
    <main className="flex-1">
      <Hero
        onSignIn={() => navigate("/signin")}
        onCreate={() => navigate("/register")}
      />
      <LoveNote />
    </main>
  );
}
