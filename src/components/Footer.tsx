import type { MouseEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { scrollToTarget } from "@/lib/lenis";
import { APPLICATIONS } from "./AppsMenu";
import Brand from "./Brand";
import { openContact } from "./contact";
import "./Footer.css";

export default function Footer() {
  const location = useLocation();
  const navigate = useNavigate();
  const goTechnology = (e: MouseEvent) => {
    e.preventDefault();
    if (location.pathname !== "/") navigate("/#technology");
    else scrollToTarget("#technology");
  };

  return (
    <footer className="footer">
      <div className="container footer__top">
        <div className="footer__brand">
          <Brand />
          <p className="footer__tag">The model is the chip.</p>
        </div>
        <div className="footer__cols">
          <nav className="footer__col" aria-label="Applications">
            <span className="label">Applications</span>
            {APPLICATIONS.map((a) => (
              <Link key={a.to} to={a.to}>
                {a.name}
              </Link>
            ))}
          </nav>
          <nav className="footer__col" aria-label="Company">
            <span className="label">Company</span>
            <a href="/#technology" onClick={goTechnology}>
              Technology
            </a>
            <button onClick={() => openContact()}>Contact</button>
          </nav>
        </div>
      </div>
      <div className="footer__giant" aria-hidden>
        <div className="footer__glow" />
        <div className="footer__dots" />
        <span>Preambl</span>
      </div>
      <div className="container footer__legal">
        <span>© {new Date().getFullYear()} Preambl. All rights reserved.</span>
        <span>Weights live in the silicon.</span>
      </div>
    </footer>
  );
}
