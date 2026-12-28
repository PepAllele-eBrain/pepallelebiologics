import { useCallback, useEffect, useState } from "react";
import Navbar from "./components/Navbar";
import Hero from "./components/Hero";
import AboutUs from "./components/AboutUs";
import Academy from "./components/Academy";
import Courses from "./components/Courses";
import Services from "./components/Services";
import ContactUs from "./components/ContactUs";
import Footer from "./components/Footer";
// Not shown on the live site, so left out here too:
// import Features from "./components/Features";
// import OurTeam from "./components/OurTeam";

export default function App() {
  const [request, setRequest] = useState<{ subject: string; id: number }>();

  /** "Ask about this" anywhere on the page fills in the contact form. */
  const ask = useCallback((subject: string) => {
    setRequest((last) => ({ subject, id: (last?.id ?? 0) + 1 }));
    document.getElementById("contact")?.scrollIntoView();
  }, []);

  // The sections do not exist yet when the browser first looks for #services.
  useEffect(() => {
    if (window.scrollY > 0 || !location.hash) return;
    document
      .getElementById(location.hash.slice(1))
      ?.scrollIntoView({ behavior: "instant" });
  }, []);

  return (
    <>
      <Navbar />
      <main>
        <Hero />
        <AboutUs />
        <Academy />
        <Courses onAsk={ask} />
        <Services onAsk={ask} />
        <ContactUs request={request} />
      </main>
      <Footer />
    </>
  );
}
