import Hero from "../components/Hero";
import InstallMeToU from "../components/InstallMeToU";
import LoveNote from "../components/LoveNote";
import { navigate } from "../router";

export default function LandingPage() {
  return (
    <main className="flex-1">
      <Hero
        onSignIn={() => navigate("/signin")}
        onCreate={() => navigate("/register")}
      />
      <div className="reveal mx-auto w-full max-w-2xl px-5 pb-1">
        <InstallMeToU />
      </div>
      <LoveNote />
    </main>
  );
}
